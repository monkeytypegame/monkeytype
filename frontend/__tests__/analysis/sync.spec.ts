import type { RawLogV1_1 } from "@monkeytype/analysis";
import type { KeystrokeLogGoalsPayload } from "@monkeytype/contracts/keystroke-logs";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  createAnalysisStorage,
  MemoryAnalysisDriver,
} from "../../src/ts/analysis/storage";
import {
  createCloudSyncManager,
  type CloudBatchPayload,
} from "../../src/ts/analysis/sync";
import { generateUlid } from "../../src/ts/analysis/ulid";

function makeLog(overrides?: Partial<RawLogV1_1>): RawLogV1_1 {
  const startedAt = overrides?.startedAt ?? 1795900000000;
  return {
    v: "1.1",
    logId: generateUlid(startedAt),
    aborted: false,
    startedAt,
    appVersion: "26.43.0",
    clock: "event.timeStamp",
    previewMs: 220,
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
      { t: 0, d: 60, code: "KeyT", key: "t" },
      { t: 50, d: 55, code: "KeyH", key: "h" },
      { t: 95, d: 65, code: "KeyE", key: "e" },
      { t: 145, d: 50, code: "Space", key: " " },
      { t: 195, d: 55, code: "KeyE", key: "e" },
      { t: 240, d: 60, code: "KeyN", key: "n" },
      { t: 290, d: 58, code: "KeyD", key: "d" },
    ],
    ...overrides,
  };
}

async function decodeRequestBody(init?: RequestInit): Promise<unknown> {
  const headers = new Headers(init?.headers);
  const isGzip = (headers.get("content-encoding") ?? "").includes("gzip");
  const body = init?.body;
  if (typeof body === "string") {
    return JSON.parse(body) as unknown;
  }
  const rawBytes =
    body instanceof Uint8Array
      ? new Uint8Array(
          body.buffer.slice(body.byteOffset, body.byteOffset + body.byteLength),
        )
      : body instanceof ArrayBuffer
        ? new Uint8Array(body)
        : new Uint8Array();
  const bytes = new Uint8Array(new ArrayBuffer(rawBytes.byteLength));
  bytes.set(rawBytes);
  if (isGzip && typeof DecompressionStream !== "undefined") {
    const stream = new Blob([bytes])
      .stream()
      .pipeThrough(new DecompressionStream("gzip"));
    return JSON.parse(await new Response(stream).text()) as unknown;
  }
  return JSON.parse(new TextDecoder().decode(bytes)) as unknown;
}

type FakeServerState = {
  batches: Map<string, { month: string; payload: CloudBatchPayload }>;
  goals: KeystrokeLogGoalsPayload | null;
  requests: { method: string; url: string; keepalive?: boolean }[];
  failNextPostCount: number;
};

function createFakeServer(): {
  state: FakeServerState;
  fetchImpl: typeof fetch;
} {
  const state: FakeServerState = {
    batches: new Map(),
    goals: null,
    requests: [],
    failNextPostCount: 0,
  };

  const fetchImpl = (async (
    input: RequestInfo | URL,
    init?: RequestInit,
  ): Promise<Response> => {
    const url =
      typeof input === "string"
        ? input
        : input instanceof URL
          ? input.href
          : input.url;
    const method = (init?.method ?? "GET").toUpperCase();
    state.requests.push({ method, url, keepalive: init?.keepalive });

    if (method === "POST" && url.endsWith("/keystroke-logs/batches")) {
      if (state.failNextPostCount > 0) {
        state.failNextPostCount -= 1;
        return new Response(JSON.stringify({ message: "Temporary outage" }), {
          status: 503,
          headers: { "Content-Type": "application/json" },
        });
      }
      const payload = (await decodeRequestBody(init)) as CloudBatchPayload;
      const d = new Date(payload.uploadedAt);
      const month = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
      state.batches.set(payload.batchId, { month, payload });
      return new Response(
        JSON.stringify({
          message: "ok",
          data: {
            batchId: payload.batchId,
            month,
            logCount: payload.logs.length,
            size: 128,
            uploadedAt: payload.uploadedAt,
          },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    }

    if (method === "GET" && url.includes("/keystroke-logs/batches/")) {
      const batchId = url.split("/").pop() ?? "";
      const found = state.batches.get(batchId);
      if (found === undefined) {
        return new Response(JSON.stringify({ message: "Not found" }), {
          status: 404,
        });
      }
      return new Response(JSON.stringify(found.payload), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }

    if (method === "GET" && url.includes("/keystroke-logs/batches")) {
      const batches = Array.from(state.batches.values()).map((entry) => ({
        batchId: entry.payload.batchId,
        month: entry.month,
        size: 128,
        uploadedAt: entry.payload.uploadedAt,
      }));
      return new Response(
        JSON.stringify({ message: "ok", data: { batches } }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    }

    if (method === "DELETE" && url.endsWith("/keystroke-logs")) {
      const deletedCount = state.batches.size + (state.goals !== null ? 1 : 0);
      state.batches.clear();
      state.goals = null;
      return new Response(
        JSON.stringify({ message: "ok", data: { deletedCount } }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    }

    if (method === "GET" && url.endsWith("/keystroke-logs/goals")) {
      return new Response(
        JSON.stringify({ message: "ok", data: state.goals }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    }

    if (method === "PUT" && url.endsWith("/keystroke-logs/goals")) {
      state.goals = (await decodeRequestBody(init)) as KeystrokeLogGoalsPayload;
      return new Response(
        JSON.stringify({ message: "ok", data: state.goals }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    }

    return new Response(JSON.stringify({ message: "Unknown URL" }), {
      status: 404,
    });
  }) as typeof fetch;

  return { state, fetchImpl };
}

describe("analysis/sync", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("keeps signed-out runs strictly local with zero network calls", async () => {
    const storage = createAnalysisStorage(new MemoryAnalysisDriver());
    const server = createFakeServer();
    const sync = createCloudSyncManager({
      storage,
      getUid: () => null,
      getIdToken: async () => null,
      backendUrl: "https://beavertype.com/api",
      clientVersion: "26.43.0",
      fetchImpl: server.fetchImpl,
      goals: {
        getLocal: () => ({ updatedAt: 0, activeGoalId: null, goals: [] }),
        applyRemote: () => undefined,
      },
    });

    await storage.saveLog(makeLog({ startedAt: 1000 }));
    await storage.saveLog(makeLog({ startedAt: 2000, aborted: true }));
    await sync.notifyLogSaved();
    await sync.flushPending();
    await sync.syncDown();
    await sync.flushForPageHide();

    expect(server.state.requests).toHaveLength(0);
    expect(sync.getStatus().phase).toBe("signed-out");
    expect(sync.getStatus().awaitingConsentCount).toBe(2);
    sync.dispose();
  });

  it("prompts once for pre-existing local logs on sign-in: approve uploads, keep-local never re-prompts", async () => {
    const driver = new MemoryAnalysisDriver();
    const legacy1 = makeLog({ startedAt: 1000 });
    const legacy2 = makeLog({ startedAt: 2000, aborted: true });
    // Seed Phase 1a records without syncState
    await driver.putLog({
      logId: legacy1.logId,
      startedAt: legacy1.startedAt,
      aborted: 0,
      goalId: "goal_words10",
      byteSize: 400,
      log: legacy1,
    });
    await driver.putLog({
      logId: legacy2.logId,
      startedAt: legacy2.startedAt,
      aborted: 1,
      goalId: "goal_words10",
      byteSize: 400,
      log: legacy2,
    });

    const storage = createAnalysisStorage(driver);
    const server = createFakeServer();
    let uid: string | null = null;
    const sync = createCloudSyncManager({
      storage,
      getUid: () => uid,
      getIdToken: async () => (uid !== null ? "tok" : null),
      backendUrl: "https://beavertype.com/api",
      clientVersion: "26.43.0",
      fetchImpl: server.fetchImpl,
      goals: {
        getLocal: () => ({ updatedAt: 0, activeGoalId: null, goals: [] }),
        applyRemote: () => undefined,
      },
    });

    // Sign in -> awaitingConsentCount === 2, zero POST uploads yet!
    uid = "user_1";
    await sync.handleAuthChange(uid);
    expect(sync.getStatus().awaitingConsentCount).toBe(2);
    expect(
      server.state.requests.filter((r) => r.method === "POST"),
    ).toHaveLength(0);

    // Branch A: "Keep local only"
    const kept = await sync.keepLocalLogsOnly();
    expect(kept).toBe(2);
    expect(sync.getStatus().awaitingConsentCount).toBe(0);
    expect(sync.getStatus().localOnlyCount).toBe(2);

    // Re-sign-in never prompts again for those 2 logs
    await sync.handleAuthChange(null);
    await sync.handleAuthChange("user_1");
    expect(sync.getStatus().awaitingConsentCount).toBe(0);

    // New run recorded while signed in STILL syncs automatically!
    const signedInLog = makeLog({ startedAt: 3000 });
    await storage.saveLog(signedInLog, { syncState: "pending" });
    const flushRes = await sync.flushPending();
    expect(flushRes).toEqual({
      uploadedBatches: 1,
      uploadedLogs: 1,
      failed: false,
    });

    // Branch B: new pre-sign-in local log + "Upload local logs"
    uid = null;
    await sync.handleAuthChange(null);
    const preSignInLog = makeLog({ startedAt: 4000 });
    await storage.saveLog(preSignInLog); // default awaiting-consent
    uid = "user_1";
    await sync.handleAuthChange(uid);
    expect(sync.getStatus().awaitingConsentCount).toBe(1);

    const approveRes = await sync.approveLocalLogsUpload();
    expect(approveRes).toEqual({
      uploadedBatches: 1,
      uploadedLogs: 1,
      failed: false,
    });
    expect(sync.getStatus().awaitingConsentCount).toBe(0);
    expect(sync.getStatus().syncedCount).toBe(2);
    expect(sync.getStatus().localOnlyCount).toBe(2);
    sync.dispose();
  });

  it("flushes automatically at threshold, after debounce, chunks >50 logs, uses keepalive on pagehide, and retries safely", async () => {
    vi.useFakeTimers();
    const storage = createAnalysisStorage(new MemoryAnalysisDriver());
    const server = createFakeServer();
    const sync = createCloudSyncManager({
      storage,
      getUid: () => "u_batch",
      getIdToken: async () => "tok",
      backendUrl: "https://beavertype.com/api",
      clientVersion: "26.43.0",
      fetchImpl: server.fetchImpl,
      compressionStreamCtor: null,
      autoFlushThreshold: 10,
      autoFlushDebounceMs: 30_000,
      baseRetryDelayMs: 5_000,
      goals: {
        getLocal: () => ({ updatedAt: 0, activeGoalId: null, goals: [] }),
        applyRemote: () => undefined,
      },
    });

    // 1. Debounce flush after 30s for 1 log
    await storage.saveLog(makeLog({ startedAt: 1000 }), {
      syncState: "pending",
    });
    await sync.notifyLogSaved();
    expect(server.state.batches.size).toBe(0);

    await vi.advanceTimersByTimeAsync(30_000);
    expect(server.state.batches.size).toBe(1);
    expect(sync.getStatus().pendingCount).toBe(0);
    expect(sync.getStatus().syncedCount).toBe(1);

    // 2. Threshold flush at 10 pending logs (immediate without waiting 30s)
    for (let i = 0; i < 10; i += 1) {
      await storage.saveLog(makeLog({ startedAt: 2000 + i }), {
        syncState: "pending",
      });
    }
    await sync.notifyLogSaved();
    await vi.advanceTimersByTimeAsync(0);
    expect(server.state.batches.size).toBe(2);
    expect(sync.getStatus().syncedCount).toBe(11);

    // 3. Chunking 55 pending logs into 2 batches (50 + 5)
    for (let i = 0; i < 55; i += 1) {
      await storage.saveLog(makeLog({ startedAt: 5000 + i }), {
        syncState: "pending",
      });
    }
    const chunkRes = await sync.flushPending();
    expect(chunkRes).toEqual({
      uploadedBatches: 2,
      uploadedLogs: 55,
      failed: false,
    });
    expect(server.state.batches.size).toBe(4);

    // 4. Retry safety on transient 503 (never drops logs)
    server.state.failNextPostCount = 1;
    const retryLog = makeLog({ startedAt: 9000 });
    await storage.saveLog(retryLog, { syncState: "pending" });
    const failedRes = await sync.flushPending();
    expect(failedRes.failed).toBe(true);
    expect(sync.getStatus().phase).toBe("error");
    expect(sync.getStatus().pendingCount).toBe(1);

    // Backoff retry after 5s succeeds!
    await vi.advanceTimersByTimeAsync(5_000);
    expect(sync.getStatus().phase).toBe("idle");
    expect(sync.getStatus().pendingCount).toBe(0);
    expect(server.state.batches.size).toBe(5);

    // 5. pagehide keepalive for small payload
    await storage.saveLog(makeLog({ startedAt: 10_000 }), {
      syncState: "pending",
    });
    await sync.flushForPageHide();
    const lastPost = [...server.state.requests]
      .reverse()
      .find((r) => r.method === "POST");
    expect(lastPost?.keepalive).toBe(true);
    sync.dispose();
  });

  it("pulls multi-device cloud batches, updates WindowedStats, syncs goals LWW, and deletes cloud logs cleanly", async () => {
    const server = createFakeServer();

    // Device A uploads 2 logs (1 completed, 1 aborted) + custom goal
    const storageA = createAnalysisStorage(new MemoryAnalysisDriver());
    const goalFromA: KeystrokeLogGoalsPayload = {
      updatedAt: 5000,
      activeGoalId: "goal_words10",
      goals: [
        {
          id: "goal_words10",
          label: "10w English — 240 WPM Peak PB",
          mode: "words",
          mode2: 10,
          language: "english",
          targetWpm: 240,
          kind: "peak",
          createdAt: 4000,
        },
      ],
    };
    const syncA = createCloudSyncManager({
      storage: storageA,
      getUid: () => "u_multi",
      getIdToken: async () => "tokA",
      backendUrl: "https://beavertype.com/api",
      clientVersion: "26.43.0",
      fetchImpl: server.fetchImpl,
      goals: {
        getLocal: () => goalFromA,
        applyRemote: () => undefined,
      },
    });
    await storageA.saveLog(makeLog({ startedAt: 1795900001000 }), {
      syncState: "pending",
    });
    await storageA.saveLog(
      makeLog({ startedAt: 1795900002000, aborted: true, abortedAt: 190 }),
      { syncState: "pending" },
    );
    await syncA.syncNow();
    expect(server.state.batches.size).toBe(1);
    expect(server.state.goals).toEqual(goalFromA);

    // Device B starts empty with auto-seeded default goal (updatedAt: 0)
    const storageB = createAnalysisStorage(new MemoryAnalysisDriver());
    let deviceBGoals: KeystrokeLogGoalsPayload = {
      updatedAt: 0,
      activeGoalId: null,
      goals: [],
    };
    const syncB = createCloudSyncManager({
      storage: storageB,
      getUid: () => "u_multi",
      getIdToken: async () => "tokB",
      backendUrl: "https://beavertype.com/api",
      clientVersion: "26.43.0",
      fetchImpl: server.fetchImpl,
      goals: {
        getLocal: () => deviceBGoals,
        applyRemote: (remote) => {
          deviceBGoals = remote;
        },
      },
    });

    const pull1 = await syncB.syncDown();
    expect(pull1).toEqual({
      fetchedBatches: 1,
      importedLogs: 2,
      skippedLogs: 0,
      cloudBatchCount: 1,
    });
    expect(deviceBGoals).toEqual(goalFromA);

    // WindowedStats on Device B match rebuild
    const statsB = await storageB.getCachedStats();
    const rebuiltB = await storageB.rebuildAllStats();
    expect(rebuiltB.logCount).toBe(2);
    expect(statsB).toEqual(rebuiltB.stats);

    // Second syncDown does NOT re-fetch already downloaded batch
    const reqCountBefore = server.state.requests.length;
    const pull2 = await syncB.syncDown();
    expect(pull2.fetchedBatches).toBe(0);
    const batchGetsAfter = server.state.requests
      .slice(reqCountBefore)
      .filter((r) => r.method === "GET" && r.url.includes("/batches/"));
    expect(batchGetsAfter).toHaveLength(0);

    // Delete cloud logs on Device B (keep local copies as local-only)
    const delRes = await syncB.deleteCloudLogs();
    expect(delRes.deletedCount).toBe(2); // 1 batch + goals.json
    expect(server.state.batches.size).toBe(0);
    expect(syncB.getStatus().cloudBatchCount).toBe(0);
    expect(syncB.getStatus().localOnlyCount).toBe(2);
    expect(syncB.getStatus().syncedCount).toBe(0);

    // Delete cloud logs with clearLocal: true wipes local IndexedDB too
    await storageB.saveLog(makeLog({ startedAt: 1795900009000 }), {
      syncState: "pending",
    });
    await syncB.flushPending();
    await syncB.deleteCloudLogs({ clearLocal: true });
    expect((await storageB.getSummary()).totalLogs).toBe(0);

    syncA.dispose();
    syncB.dispose();
  });

  it("uploads gzipped Content-Encoding batches when CompressionStream is available", async () => {
    if (typeof CompressionStream === "undefined") return;
    const storage = createAnalysisStorage(new MemoryAnalysisDriver());
    let seenEncoding: string | null = null;
    const server = createFakeServer();
    const wrappedFetch = (async (
      input: RequestInfo | URL,
      init?: RequestInit,
    ) => {
      if ((init?.method ?? "GET").toUpperCase() === "POST") {
        seenEncoding = new Headers(init?.headers).get("content-encoding");
      }
      return server.fetchImpl(input, init);
    }) as typeof fetch;

    const sync = createCloudSyncManager({
      storage,
      getUid: () => "u_gzip",
      getIdToken: async () => "tok",
      backendUrl: "https://beavertype.com/api",
      clientVersion: "26.43.0",
      fetchImpl: wrappedFetch,
      goals: {
        getLocal: () => ({ updatedAt: 0, activeGoalId: null, goals: [] }),
        applyRemote: () => undefined,
      },
    });

    await storage.saveLog(makeLog({ startedAt: 1795900010000 }), {
      syncState: "pending",
    });
    const res = await sync.flushPending();
    expect(res).toEqual({ uploadedBatches: 1, uploadedLogs: 1, failed: false });
    expect(seenEncoding).toBe("gzip");
    expect(server.state.batches.size).toBe(1);
    sync.dispose();
  });
});
