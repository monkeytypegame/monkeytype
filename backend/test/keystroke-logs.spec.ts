import { describe, expect, it, vi } from "vitest";
import { env } from "cloudflare:workers";
import worker, { app } from "../src/index";
import {
  MAX_COMPRESSED_BATCH_BYTES,
  MAX_LOGS_PER_BATCH,
  purgeUserKeystrokeLogs,
} from "../src/routes/keystroke-logs";
import { call, emulatorToken, signUp } from "./helpers";

const CROCKFORD = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";

function makeUlid(seed: number): string {
  let n = seed;
  let suffix = "";
  for (let i = 0; i < 16; i += 1) {
    suffix = (CROCKFORD[n % 32] ?? "0") + suffix;
    n = Math.floor(n / 32);
  }
  return `01JDM8Z6N3${suffix}`;
}

function makeRawLog(
  logId: string,
  overrides: Record<string, unknown> = {},
): Record<string, unknown> {
  return {
    v: "1.1",
    logId,
    aborted: false,
    startedAt: Date.UTC(2026, 11, 4, 12, 0, 0),
    appVersion: "26.43.0",
    clock: "event.timeStamp",
    previewMs: 250,
    platform: "mac",
    settings: {
      stopOnError: "off",
      blindMode: false,
      lazyMode: false,
      emulatedLayout: null,
      source: "free",
    },
    goal: {
      id: "goal_words10",
      mode: "words",
      mode2: 10,
      language: "english",
      kind: "peak",
    },
    target: "the end now",
    events: [
      { t: 0, d: 55, code: "KeyT", key: "t" },
      { t: 48, d: 52, code: "KeyH", key: "h" },
      { t: 92, d: 60, code: "KeyE", key: "e" },
    ],
    ...overrides,
  };
}

async function gzipJson(value: unknown): Promise<Uint8Array> {
  const raw = new TextEncoder().encode(JSON.stringify(value));
  const stream = new Blob([raw])
    .stream()
    .pipeThrough(new CompressionStream("gzip"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

async function gunzipToJson<T>(bytes: ArrayBuffer): Promise<T> {
  const stream = new Blob([bytes])
    .stream()
    .pipeThrough(new DecompressionStream("gzip"));
  const text = await new Response(stream).text();
  return JSON.parse(text) as T;
}

const ctx = {
  waitUntil: (): undefined => undefined,
  passThroughOnException: (): undefined => undefined,
  props: {},
} as unknown as ExecutionContext;

describe("keystroke-logs R2 sync routes", () => {
  it("uploads gzipped and plain JSON batches, lists, downloads both encodings, and handles idempotent re-upload", async () => {
    const uid = "kl_user_1";
    const batchId1 = makeUlid(1);
    const batchId2 = makeUlid(2);
    const uploadedAt = Date.UTC(2026, 11, 4, 15, 0, 0); // 2026-12

    const batchPayload1 = {
      v: "1.1",
      batchId: batchId1,
      uploadedAt,
      logs: [
        makeRawLog(makeUlid(101)),
        makeRawLog(makeUlid(102), { aborted: true, abortedAt: 180 }),
      ],
    };

    // 1. Upload gzipped batch
    const gzBytes = await gzipJson(batchPayload1);
    const uploadGz = await app.request(
      "/keystroke-logs/batches",
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${emulatorToken(uid)}`,
          "Content-Type": "application/json",
          "Content-Encoding": "gzip",
        },
        body: gzBytes,
      },
      env,
    );
    expect(uploadGz.status).toBe(200);
    const uploadGzJson = (await uploadGz.json()) as {
      data: {
        batchId: string;
        month: string;
        logCount: number;
        size: number;
        uploadedAt: number;
      };
    };
    expect(uploadGzJson.data).toMatchObject({
      batchId: batchId1,
      month: "2026-12",
      logCount: 2,
      uploadedAt,
    });
    expect(uploadGzJson.data.size).toBe(gzBytes.byteLength);

    // Verify exact R2 object path
    const stored = await env.BLOBS.head(
      `logs/${uid}/2026-12/${batchId1}.json.gz`,
    );
    expect(stored).not.toBeNull();
    expect(stored?.httpMetadata?.contentEncoding).toBe("gzip");

    // 2. Upload plain JSON batch (Worker gzips on write)
    const batchPayload2 = {
      v: "1.1",
      batchId: batchId2,
      uploadedAt: Date.UTC(2026, 10, 20, 8, 0, 0), // 2026-11
      logs: [makeRawLog(makeUlid(103))],
    };
    const uploadPlain = await call("POST", "/keystroke-logs/batches", {
      uid,
      body: batchPayload2,
    });
    expect(uploadPlain.status).toBe(200);
    expect(uploadPlain.body.data).toMatchObject({
      batchId: batchId2,
      month: "2026-11",
      logCount: 1,
    });

    // Also save goals.json to verify listBatches excludes it
    const putGoalsRes = await call("PUT", "/keystroke-logs/goals", {
      uid,
      body: {
        updatedAt: uploadedAt,
        goals: [
          {
            id: "goal_words10",
            mode: "words",
            mode2: 10,
            language: "english",
            kind: "peak",
          },
        ],
      },
    });
    expect(putGoalsRes.status).toBe(200);

    // 3. Idempotent re-upload of batchId1
    const reupload = await call("POST", "/keystroke-logs/batches", {
      uid,
      body: batchPayload1,
    });
    expect(reupload.status).toBe(200);

    // 4. List batches (must exclude goals.json and not duplicate batchId1)
    const listed = await call("GET", "/keystroke-logs/batches", { uid });
    expect(listed.status).toBe(200);
    expect(listed.body.data.batches).toHaveLength(2);
    const ids = (listed.body.data.batches as { batchId: string }[]).map(
      (b) => b.batchId,
    );
    expect(ids.sort()).toEqual([batchId1, batchId2].sort());

    // 5. Paginated list with limit=1
    const page1 = await call("GET", "/keystroke-logs/batches?limit=1", { uid });
    expect(page1.status).toBe(200);
    expect(page1.body.data.batches).toHaveLength(1);
    expect(page1.body.data.cursor).toBeTruthy();

    // 6. Download without Accept-Encoding: gzip -> decoded JSON
    const getPlain = await app.request(
      `/keystroke-logs/batches/2026-12/${batchId1}`,
      {
        headers: {
          Authorization: `Bearer ${emulatorToken(uid)}`,
        },
      },
      env,
    );
    expect(getPlain.status).toBe(200);
    expect(getPlain.headers.get("content-type")).toContain("application/json");
    expect(getPlain.headers.get("content-encoding")).toBeNull();
    expect(await getPlain.json()).toEqual(batchPayload1);

    // 7. Download with Accept-Encoding: gzip -> streamed gzipped bytes
    const getGz = await app.request(
      `/keystroke-logs/batches/2026-12/${batchId1}`,
      {
        headers: {
          Authorization: `Bearer ${emulatorToken(uid)}`,
          "Accept-Encoding": "gzip, deflate, br",
        },
      },
      env,
    );
    expect(getGz.status).toBe(200);
    expect(getGz.headers.get("content-encoding")).toBe("gzip");
    expect(getGz.headers.get("vary")).toContain("Accept-Encoding");
    const decoded = await gunzipToJson<typeof batchPayload1>(
      await getGz.arrayBuffer(),
    );
    expect(decoded).toEqual(batchPayload1);

    // 8. Delete all cloud logs (deletes 2 batches + goals.json = 3 objects)
    const delRes = await call("DELETE", "/keystroke-logs", { uid });
    expect(delRes.status).toBe(200);
    expect(delRes.body.data).toEqual({ deletedCount: 3 });

    const afterList = await call("GET", "/keystroke-logs/batches", { uid });
    expect(afterList.body.data.batches).toEqual([]);
    const afterGoals = await call("GET", "/keystroke-logs/goals", { uid });
    expect(afterGoals.body.data).toBeNull();
  });

  it("preserves optional adaptive metadata on completed and aborted logs", async () => {
    const uid = "kl_user_adaptive";
    const batchId = makeUlid(7);
    const payload = {
      v: "1.1",
      batchId,
      uploadedAt: Date.UTC(2026, 11, 4, 15, 0, 0),
      logs: [
        makeRawLog(makeUlid(701), {
          adaptive: {
            kind: "adaptive",
            policyVersion: "d1.0",
            p: 0.4,
            targets: ["th", "␣e", "e␣"],
          },
        }),
        makeRawLog(makeUlid(702), {
          aborted: true,
          abortedAt: 90,
          adaptive: { kind: "probe", policyVersion: "d1.0", p: 0 },
        }),
        makeRawLog(makeUlid(703)), // legacy log without adaptive
      ],
    };
    const up = await call("POST", "/keystroke-logs/batches", {
      uid,
      body: payload,
    });
    expect(up.status).toBe(200);
    expect(up.body.data.logCount).toBe(3);

    const got = await call(
      "GET",
      `/keystroke-logs/batches/2026-12/${batchId}`,
      { uid },
    );
    expect(got.status).toBe(200);
    expect(got.body).toEqual(payload);

    const bad = await call("POST", "/keystroke-logs/batches", {
      uid,
      body: {
        ...payload,
        batchId: makeUlid(8),
        logs: [
          makeRawLog(makeUlid(801), {
            adaptive: { kind: "drill", policyVersion: "d1.0", p: 2 },
          }),
        ],
      },
    });
    expect(bad.status).toBe(422);
  });

  it("enforces strict uid isolation across batches, goals, and deletion", async () => {
    const uidA = "kl_iso_a";
    const uidB = "kl_iso_b";
    const batchA = makeUlid(201);
    const batchB = makeUlid(202);
    const ts = Date.UTC(2026, 11, 4);

    // Unauthenticated requests rejected
    expect((await call("GET", "/keystroke-logs/batches")).status).toBe(401);
    expect((await call("DELETE", "/keystroke-logs")).status).toBe(401);
    expect((await call("GET", "/keystroke-logs/goals")).status).toBe(401);

    await call("POST", "/keystroke-logs/batches", {
      uid: uidA,
      body: {
        v: "1.1",
        batchId: batchA,
        uploadedAt: ts,
        logs: [makeRawLog(makeUlid(211))],
      },
    });
    await call("POST", "/keystroke-logs/batches", {
      uid: uidB,
      body: {
        v: "1.1",
        batchId: batchB,
        uploadedAt: ts,
        logs: [makeRawLog(makeUlid(212))],
      },
    });
    await call("PUT", "/keystroke-logs/goals", {
      uid: uidB,
      body: {
        updatedAt: ts,
        goals: [
          {
            id: "goal_b",
            mode: "time",
            mode2: 60,
            language: "english",
            kind: "sustained",
          },
        ],
      },
    });

    // User A only sees batchA
    const listA = await call("GET", "/keystroke-logs/batches", { uid: uidA });
    expect(
      (listA.body.data.batches as { batchId: string }[]).map((b) => b.batchId),
    ).toEqual([batchA]);

    // User A cannot download User B's batch
    const readBAsA = await call(
      "GET",
      `/keystroke-logs/batches/2026-12/${batchB}`,
      { uid: uidA },
    );
    expect(readBAsA.status).toBe(404);

    // User A cannot see User B's goals
    const goalsA = await call("GET", "/keystroke-logs/goals", { uid: uidA });
    expect(goalsA.status).toBe(200);
    expect(goalsA.body.data).toBeNull();

    // User A deleting cloud logs does not touch User B's objects
    const delA = await call("DELETE", "/keystroke-logs", { uid: uidA });
    expect(delA.body.data).toEqual({ deletedCount: 1 });

    const listB = await call("GET", "/keystroke-logs/batches", { uid: uidB });
    expect(listB.body.data.batches).toHaveLength(1);
    const goalsB = await call("GET", "/keystroke-logs/goals", { uid: uidB });
    expect(goalsB.body.data.goals).toHaveLength(1);
  });

  it("rejects path traversal, bad month/ULID, invalid payloads, oversized batches, and >50 goals", async () => {
    const uid = "kl_validate";
    const validBatchId = makeUlid(301);

    // Path traversal / invalid month / invalid ULID on GET
    const badPaths = [
      `/keystroke-logs/batches/2026-13/${validBatchId}`,
      `/keystroke-logs/batches/2026-00/${validBatchId}`,
      `/keystroke-logs/batches/..%2Fother/${validBatchId}`,
      `/keystroke-logs/batches/2026-12/not-a-ulid`,
      `/keystroke-logs/batches/2026-12/..%2F..%2Fsecret`,
    ];
    for (const p of badPaths) {
      const res = await call("GET", p, { uid });
      expect([404, 422]).toContain(res.status);
    }

    // Invalid batch payloads on POST
    const badMonth = await call("POST", "/keystroke-logs/batches", {
      uid,
      body: {
        v: "1.1",
        batchId: validBatchId,
        month: "2026-99",
        uploadedAt: Date.UTC(2026, 11, 4),
        logs: [makeRawLog(makeUlid(310))],
      },
    });
    expect(badMonth.status).toBe(422);

    const badBatchId = await call("POST", "/keystroke-logs/batches", {
      uid,
      body: {
        v: "1.1",
        batchId: "../escape",
        uploadedAt: Date.UTC(2026, 11, 4),
        logs: [makeRawLog(makeUlid(311))],
      },
    });
    expect(badBatchId.status).toBe(422);

    const emptyLogs = await call("POST", "/keystroke-logs/batches", {
      uid,
      body: {
        v: "1.1",
        batchId: validBatchId,
        uploadedAt: Date.UTC(2026, 11, 4),
        logs: [],
      },
    });
    expect(emptyLogs.status).toBe(422);

    const badLogId = await call("POST", "/keystroke-logs/batches", {
      uid,
      body: {
        v: "1.1",
        batchId: validBatchId,
        uploadedAt: Date.UTC(2026, 11, 4),
        logs: [makeRawLog("not-a-ulid")],
      },
    });
    expect(badLogId.status).toBe(422);

    // Too many logs (> MAX_LOGS_PER_BATCH)
    const tooManyLogs = Array.from({ length: MAX_LOGS_PER_BATCH + 1 }, (_, i) =>
      makeRawLog(makeUlid(400 + i)),
    );
    const tooManyRes = await call("POST", "/keystroke-logs/batches", {
      uid,
      body: {
        v: "1.1",
        batchId: validBatchId,
        uploadedAt: Date.UTC(2026, 11, 4),
        logs: tooManyLogs,
      },
    });
    expect(tooManyRes.status).toBe(422);

    // Corrupted gzip body
    const badGzip = await app.request(
      "/keystroke-logs/batches",
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${emulatorToken(uid)}`,
          "Content-Type": "application/json",
          "Content-Encoding": "gzip",
        },
        body: new Uint8Array([1, 2, 3, 4, 5]),
      },
      env,
    );
    expect(badGzip.status).toBe(400);

    // Oversized compressed body (> 2 MB)
    const hugeCompressed = new Uint8Array(MAX_COMPRESSED_BATCH_BYTES + 16);
    const oversizedRes = await app.request(
      "/keystroke-logs/batches",
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${emulatorToken(uid)}`,
          "Content-Type": "application/json",
          "Content-Encoding": "gzip",
        },
        body: hugeCompressed,
      },
      env,
    );
    expect(oversizedRes.status).toBe(413);

    // Goals validation: > 50 goals rejected
    const tooManyGoals = Array.from({ length: 51 }, (_, i) => ({
      id: `goal_${i}`,
      mode: "words",
      mode2: 10,
      language: "english",
      kind: "peak",
    }));
    const badGoals = await call("PUT", "/keystroke-logs/goals", {
      uid,
      body: { updatedAt: Date.now(), goals: tooManyGoals },
    });
    expect(badGoals.status).toBe(422);
  });

  it("round-trips goals and works through the /api/* prefix", async () => {
    const uid = "kl_goals_api";
    const payload = {
      updatedAt: 1796400000000,
      activeGoalId: "goal_main",
      goals: [
        {
          id: "goal_main",
          label: "10w English — 240 WPM Peak PB",
          mode: "words",
          mode2: 10,
          language: "english",
          targetWpm: 240,
          kind: "peak",
          createdAt: 1796300000000,
        },
      ],
    };

    const putRes = await worker.fetch(
      new Request("https://beavertype.com/api/keystroke-logs/goals", {
        method: "PUT",
        headers: {
          Authorization: `Bearer ${emulatorToken(uid)}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(payload),
      }),
      env,
      ctx,
    );
    expect(putRes.status).toBe(200);

    const getRes = await worker.fetch(
      new Request("https://beavertype.com/api/keystroke-logs/goals", {
        headers: {
          Authorization: `Bearer ${emulatorToken(uid)}`,
        },
      }),
      env,
      ctx,
    );
    expect(getRes.status).toBe(200);
    const getBody = await getRes.json<{ data: typeof payload }>();
    expect(getBody.data).toEqual(payload);
  });

  it("purges all R2 objects under logs/{uid}/ on users.reset and users.delete (including paginated lists)", async () => {
    const resetUid = "kl_reset_user";
    const deleteUid = "kl_delete_user";
    const bystanderUid = "kl_bystander";

    await signUp(resetUid, "kl_reset_name");
    await signUp(deleteUid, "kl_delete_name");

    // Seed multiple R2 objects for resetUid, deleteUid, and bystanderUid
    await env.BLOBS.put(
      `logs/${resetUid}/2026-11/${makeUlid(501)}.json.gz`,
      "a",
    );
    await env.BLOBS.put(
      `logs/${resetUid}/2026-12/${makeUlid(502)}.json.gz`,
      "b",
    );
    await env.BLOBS.put(`logs/${resetUid}/goals.json`, "{}");

    await env.BLOBS.put(
      `logs/${deleteUid}/2026-12/${makeUlid(503)}.json.gz`,
      "c",
    );
    await env.BLOBS.put(`logs/${deleteUid}/goals.json`, "{}");

    await env.BLOBS.put(
      `logs/${bystanderUid}/2026-12/${makeUlid(504)}.json.gz`,
      "keep",
    );

    // 1. users.reset purges resetUid's R2 objects
    const resetRes = await call("PATCH", "/users/reset", { uid: resetUid });
    expect(resetRes.status).toBe(200);
    const resetRemaining = await env.BLOBS.list({
      prefix: `logs/${resetUid}/`,
    });
    expect(resetRemaining.objects).toHaveLength(0);

    // 2. users.delete purges deleteUid's R2 objects (mock Firebase identityToolkit fetch)
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(new Response("{}", { status: 200 }));
    try {
      const delRes = await call("DELETE", "/users", { uid: deleteUid });
      expect(delRes.status).toBe(200);
    } finally {
      fetchSpy.mockRestore();
    }

    const deleteRemaining = await env.BLOBS.list({
      prefix: `logs/${deleteUid}/`,
    });
    expect(deleteRemaining.objects).toHaveLength(0);

    // Bystander's R2 object is untouched
    const bystanderRemaining = await env.BLOBS.list({
      prefix: `logs/${bystanderUid}/`,
    });
    expect(bystanderRemaining.objects).toHaveLength(1);

    // 3. Direct pagination test of purgeUserKeystrokeLogs across multiple list pages
    const deletedKeys: string[] = [];
    let pageCalls = 0;
    const fakeBucket = {
      async list(opts: { cursor?: string }) {
        pageCalls += 1;
        if (opts.cursor === undefined) {
          return {
            objects: [{ key: "logs/paged/2026-11/A.json.gz" }],
            truncated: true,
            cursor: "c2",
          };
        }
        return {
          objects: [
            { key: "logs/paged/2026-12/B.json.gz" },
            { key: "logs/paged/goals.json" },
          ],
          truncated: false,
        };
      },
      async delete(keys: string | string[]) {
        deletedKeys.push(...(Array.isArray(keys) ? keys : [keys]));
      },
    } as unknown as R2Bucket;

    const count = await purgeUserKeystrokeLogs(fakeBucket, "paged");
    expect(pageCalls).toBe(2);
    expect(count).toBe(3);
    expect(deletedKeys).toEqual([
      "logs/paged/2026-11/A.json.gz",
      "logs/paged/2026-12/B.json.gz",
      "logs/paged/goals.json",
    ]);
  });
});
