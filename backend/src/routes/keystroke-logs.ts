import type { Hono } from "hono";
import {
  KEYSTROKE_LOG_MONTH_REGEX,
  KEYSTROKE_LOG_ULID_REGEX,
  KeystrokeLogGoalsPayloadSchema,
  type KeystrokeLogBatchMeta,
  type keystrokeLogsContract,
} from "@monkeytype/contracts/keystroke-logs";
import { authenticate } from "../auth";
import { ValidationError, type Handlers } from "../contract";
import type { AppContext, AppEnv } from "../env";
import { MonkeyError } from "../error";

export const MAX_COMPRESSED_BATCH_BYTES = 2 * 1024 * 1024; // 2 MB
export const MAX_UNCOMPRESSED_BATCH_BYTES = 16 * 1024 * 1024; // 16 MB
export const MAX_LOGS_PER_BATCH = 200;

const BATCH_KEY_SUFFIX_REGEX =
  /^(\d{4}-(?:0[1-9]|1[0-2]))\/([0-9A-HJKMNP-TV-Z]{26})\.json\.gz$/;

const R2_DELETE_BATCH_SIZE = 1000;

const ok = <T>(message: string, data: T): { message: string; data: T } => ({
  message,
  data,
});

function requireBlobs(c: AppContext): R2Bucket {
  if (c.env.BLOBS === undefined) {
    throw new MonkeyError(503, "Keystroke log storage is not configured");
  }
  return c.env.BLOBS;
}

function userLogsPrefix(uid: string): string {
  return `logs/${uid}/`;
}

function batchObjectKey(uid: string, month: string, batchId: string): string {
  return `logs/${uid}/${month}/${batchId}.json.gz`;
}

function goalsObjectKey(uid: string): string {
  return `logs/${uid}/goals.json`;
}

function formatUtcMonth(epochMs: number): string {
  const date = new Date(epochMs);
  const year = date.getUTCFullYear();
  const month = String(date.getUTCMonth() + 1).padStart(2, "0");
  return `${String(year).padStart(4, "0")}-${month}`;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * Reads a ReadableStream up to `maxBytes`, aborting early if the stream exceeds the cap.
 */
async function readStreamWithLimit(
  stream: ReadableStream<unknown>,
  maxBytes: number,
  tooLargeMessage: string,
): Promise<Uint8Array> {
  const reader = stream.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;

  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!(value instanceof Uint8Array) || value.byteLength === 0) continue;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel();
        throw new MonkeyError(413, tooLargeMessage);
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }

  const out = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return out;
}

async function gzipBytes(
  data: Uint8Array,
  maxCompressedBytes: number,
): Promise<Uint8Array> {
  const inputStream = new Blob([data]).stream();
  const compressedStream = inputStream.pipeThrough(
    new CompressionStream("gzip"),
  );
  return readStreamWithLimit(
    compressedStream,
    maxCompressedBytes,
    "Keystroke log batch exceeds maximum compressed size (2 MB)",
  );
}

async function gunzipBytes(
  compressed: Uint8Array,
  maxUncompressedBytes: number,
): Promise<Uint8Array> {
  try {
    const inputStream = new Blob([compressed]).stream();
    const decompressedStream = inputStream.pipeThrough(
      new DecompressionStream("gzip"),
    );
    return await readStreamWithLimit(
      decompressedStream,
      maxUncompressedBytes,
      "Decompressed keystroke log batch exceeds maximum allowed size",
    );
  } catch (err) {
    if (err instanceof MonkeyError) throw err;
    throw new MonkeyError(400, "Invalid gzip payload");
  }
}

type ValidatedBatchSummary = {
  batchId: string;
  month: string;
  uploadedAt: number;
  logCount: number;
};

/**
 * Fast structural validation for uploaded raw log batches (O(logs.length),
 * never runs align() or accumulate() to stay well below Workers' 10 ms CPU cap).
 */
function validateBatchPayload(
  payload: unknown,
  queryMonth?: string,
): ValidatedBatchSummary {
  const errors: string[] = [];
  if (!isPlainObject(payload)) {
    throw new ValidationError("Invalid request data schema", [
      "Batch payload must be a JSON object",
    ]);
  }

  if (payload["v"] !== "1.1") {
    errors.push('"v" must equal "1.1"');
  }

  const batchId = payload["batchId"];
  if (typeof batchId !== "string" || !KEYSTROKE_LOG_ULID_REGEX.test(batchId)) {
    errors.push('"batchId" must be a valid 26-character ULID');
  }

  const uploadedAt = payload["uploadedAt"];
  const validUploadedAt =
    typeof uploadedAt === "number" &&
    Number.isFinite(uploadedAt) &&
    uploadedAt >= 0;
  if (!validUploadedAt) {
    errors.push('"uploadedAt" must be a non-negative finite epoch ms number');
  }

  const explicitMonth =
    payload["month"] !== undefined ? payload["month"] : queryMonth;
  let month = "";
  if (explicitMonth !== undefined) {
    if (
      typeof explicitMonth !== "string" ||
      !KEYSTROKE_LOG_MONTH_REGEX.test(explicitMonth)
    ) {
      errors.push('"month" must match YYYY-MM (01-12)');
    } else {
      month = explicitMonth;
    }
  } else if (validUploadedAt) {
    month = formatUtcMonth(uploadedAt);
    if (!KEYSTROKE_LOG_MONTH_REGEX.test(month)) {
      errors.push('"uploadedAt" must produce a valid YYYY-MM month');
    }
  }

  const logs = payload["logs"];
  if (!Array.isArray(logs)) {
    errors.push('"logs" must be an array');
  } else if (logs.length === 0) {
    errors.push('"logs" must contain at least 1 log');
  } else if (logs.length > MAX_LOGS_PER_BATCH) {
    errors.push(
      `"logs" exceeds maximum batch size of ${MAX_LOGS_PER_BATCH} logs`,
    );
  } else {
    for (let i = 0; i < logs.length; i += 1) {
      const item: unknown = logs[i];
      if (!isPlainObject(item)) {
        errors.push(`"logs.${i}" must be an object`);
        if (errors.length >= 10) break;
        continue;
      }
      if (item["v"] !== "1.1") {
        errors.push(`"logs.${i}.v" must equal "1.1"`);
      }
      const logId = item["logId"];
      if (typeof logId !== "string" || !KEYSTROKE_LOG_ULID_REGEX.test(logId)) {
        errors.push(`"logs.${i}.logId" must be a valid 26-character ULID`);
      }
      const startedAt = item["startedAt"];
      if (
        typeof startedAt !== "number" ||
        !Number.isFinite(startedAt) ||
        startedAt < 0
      ) {
        errors.push(`"logs.${i}.startedAt" must be a non-negative number`);
      }
      if (!Array.isArray(item["events"])) {
        errors.push(`"logs.${i}.events" must be an array`);
      }
      const adaptive = item["adaptive"];
      if (
        adaptive !== undefined &&
        (!isPlainObject(adaptive) ||
          (adaptive["kind"] !== "adaptive" && adaptive["kind"] !== "probe") ||
          typeof adaptive["policyVersion"] !== "string" ||
          typeof adaptive["p"] !== "number" ||
          !(adaptive["p"] >= 0 && adaptive["p"] <= 1))
      ) {
        errors.push(
          `"logs.${i}.adaptive" must be { kind: "adaptive" | "probe", policyVersion, p in [0, 1] }`,
        );
      }
      if (errors.length >= 10) break;
    }
  }

  if (errors.length > 0) {
    throw new ValidationError("Invalid request data schema", errors);
  }

  return {
    batchId: batchId as string,
    month,
    uploadedAt: Math.floor(uploadedAt as number),
    logCount: (logs as unknown[]).length,
  };
}

/**
 * Deletes every R2 object under `logs/{uid}/` (batches and goals), paginating
 * in chunks of up to 1,000 keys per R2 delete call.
 */
export async function purgeUserKeystrokeLogs(
  blobs: R2Bucket | undefined,
  uid: string,
): Promise<number> {
  if (blobs === undefined || uid === "") return 0;
  const prefix = userLogsPrefix(uid);
  let cursor: string | undefined;
  let deletedCount = 0;

  do {
    const listed = await blobs.list({
      prefix,
      cursor,
      limit: R2_DELETE_BATCH_SIZE,
    });
    if (listed.objects.length > 0) {
      const keys = listed.objects.map((obj) => obj.key);
      await blobs.delete(keys);
      deletedCount += keys.length;
    }
    cursor = listed.truncated ? listed.cursor : undefined;
  } while (cursor !== undefined);

  return deletedCount;
}

export const keystrokeLogs: Handlers<typeof keystrokeLogsContract> = {
  async listBatches({ query }, c) {
    const blobs = requireBlobs(c);
    const uid = c.var.token.uid;
    const prefix = userLogsPrefix(uid);

    const listed = await blobs.list({
      prefix,
      cursor: query.cursor,
      limit: query.limit ?? 500,
      include: ["customMetadata"],
    });

    const batches: KeystrokeLogBatchMeta[] = [];
    for (const obj of listed.objects) {
      if (!obj.key.startsWith(prefix)) continue;
      const suffix = obj.key.slice(prefix.length);
      const match = BATCH_KEY_SUFFIX_REGEX.exec(suffix);
      if (match === null) continue;
      const month = match[1];
      const batchId = match[2];
      if (month === undefined || batchId === undefined) continue;

      const metaUploadedAt = Number(obj.customMetadata?.["uploadedAt"]);
      const uploadedAt =
        Number.isFinite(metaUploadedAt) && metaUploadedAt >= 0
          ? Math.floor(metaUploadedAt)
          : obj.uploaded.getTime();

      batches.push({
        batchId,
        month,
        size: obj.size,
        uploadedAt,
      });
    }

    return ok("Keystroke log batches retrieved", {
      batches,
      ...(listed.truncated ? { cursor: listed.cursor } : {}),
    });
  },

  async deleteAll(_req, c) {
    const blobs = requireBlobs(c);
    const deletedCount = await purgeUserKeystrokeLogs(blobs, c.var.token.uid);
    return ok("Cloud keystroke logs deleted", { deletedCount });
  },

  async getGoals(_req, c) {
    const blobs = requireBlobs(c);
    const obj = await blobs.get(goalsObjectKey(c.var.token.uid));
    if (obj === null) {
      return ok("Keystroke log goals retrieved", null);
    }
    const raw: unknown = await obj.json().catch(() => null);
    const parsed = KeystrokeLogGoalsPayloadSchema.safeParse(raw);
    if (!parsed.success) {
      return ok("Keystroke log goals retrieved", null);
    }
    return ok("Keystroke log goals retrieved", parsed.data);
  },

  async putGoals({ body }, c) {
    const blobs = requireBlobs(c);
    await blobs.put(goalsObjectKey(c.var.token.uid), JSON.stringify(body), {
      httpMetadata: { contentType: "application/json" },
    });
    return ok("Keystroke log goals saved", body);
  },
};

/**
 * Registers binary/streaming keystroke log batch endpoints directly on Hono
 * so uploads support `Content-Encoding: gzip` + strict compressed size caps
 * and downloads stream R2 objects cleanly without double buffering.
 */
export function registerKeystrokeLogStreamRoutes(app: Hono<AppEnv>): void {
  app.post("/keystroke-logs/batches", authenticate(), async (c) => {
    const blobs = requireBlobs(c);
    const uid = c.var.token.uid;
    const bodyStream = c.req.raw.body;
    if (bodyStream === null) {
      throw new MonkeyError(400, "Empty request body");
    }

    const contentEncoding = (
      c.req.header("content-encoding") ?? ""
    ).toLowerCase();
    const isGzip = contentEncoding
      .split(",")
      .map((part) => part.trim())
      .includes("gzip");

    let compressedBytes: Uint8Array;
    let jsonBytes: Uint8Array;

    if (isGzip) {
      const contentLength = Number(c.req.header("content-length"));
      if (
        Number.isFinite(contentLength) &&
        contentLength > MAX_COMPRESSED_BATCH_BYTES
      ) {
        throw new MonkeyError(
          413,
          "Keystroke log batch exceeds maximum compressed size (2 MB)",
        );
      }
      compressedBytes = await readStreamWithLimit(
        bodyStream,
        MAX_COMPRESSED_BATCH_BYTES,
        "Keystroke log batch exceeds maximum compressed size (2 MB)",
      );
      jsonBytes = await gunzipBytes(
        compressedBytes,
        MAX_UNCOMPRESSED_BATCH_BYTES,
      );
    } else {
      const contentLength = Number(c.req.header("content-length"));
      if (
        Number.isFinite(contentLength) &&
        contentLength > MAX_UNCOMPRESSED_BATCH_BYTES
      ) {
        throw new MonkeyError(
          413,
          "Keystroke log batch exceeds maximum allowed size",
        );
      }
      jsonBytes = await readStreamWithLimit(
        bodyStream,
        MAX_UNCOMPRESSED_BATCH_BYTES,
        "Keystroke log batch exceeds maximum allowed size",
      );
      compressedBytes = await gzipBytes(jsonBytes, MAX_COMPRESSED_BATCH_BYTES);
    }

    let parsed: unknown;
    try {
      parsed = JSON.parse(new TextDecoder().decode(jsonBytes));
    } catch {
      throw new MonkeyError(400, "Invalid JSON body");
    }

    const summary = validateBatchPayload(parsed, c.req.query("month"));
    const key = batchObjectKey(uid, summary.month, summary.batchId);

    await blobs.put(key, compressedBytes, {
      httpMetadata: {
        contentType: "application/json",
        contentEncoding: "gzip",
      },
      customMetadata: {
        uploadedAt: String(summary.uploadedAt),
        logCount: String(summary.logCount),
      },
    });

    return c.json(
      ok("Keystroke log batch uploaded", {
        batchId: summary.batchId,
        month: summary.month,
        logCount: summary.logCount,
        size: compressedBytes.byteLength,
        uploadedAt: summary.uploadedAt,
      }),
    );
  });

  app.get(
    "/keystroke-logs/batches/:month/:batchId",
    authenticate(),
    async (c) => {
      const blobs = requireBlobs(c);
      const uid = c.var.token.uid;
      const month = c.req.param("month");
      const batchId = c.req.param("batchId");

      const errors: string[] = [];
      if (!KEYSTROKE_LOG_MONTH_REGEX.test(month)) {
        errors.push('"month" must match YYYY-MM (01-12)');
      }
      if (!KEYSTROKE_LOG_ULID_REGEX.test(batchId)) {
        errors.push('"batchId" must be a valid 26-character ULID');
      }
      if (errors.length > 0) {
        throw new ValidationError("Invalid path parameter schema", errors);
      }

      const obj = await blobs.get(batchObjectKey(uid, month, batchId));
      if (obj === null) {
        throw new MonkeyError(404, "Keystroke log batch not found");
      }

      const acceptEncoding = c.req.header("accept-encoding") ?? "";
      const clientAcceptsGzip = /\bgzip\b/i.test(acceptEncoding);
      const storedGzip =
        (obj.httpMetadata?.contentEncoding ?? "gzip").toLowerCase() === "gzip";

      if (storedGzip && clientAcceptsGzip) {
        return new Response(obj.body, {
          status: 200,
          headers: {
            "Content-Type": "application/json",
            "Content-Encoding": "gzip",
            Vary: "Accept-Encoding",
            "Cache-Control": "private, max-age=31536000, immutable",
          },
          encodeBody: "manual",
        });
      }

      const stream = storedGzip
        ? obj.body.pipeThrough(new DecompressionStream("gzip"))
        : obj.body;

      return new Response(stream, {
        status: 200,
        headers: {
          "Content-Type": "application/json",
          Vary: "Accept-Encoding",
          "Cache-Control": "private, max-age=31536000, immutable",
        },
      });
    },
  );
}
