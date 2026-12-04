import type { RawLogV1_1 } from "@monkeytype/analysis";
import { describe, expect, it } from "vitest";
import {
  createAnalysisStorage,
  createExportArtifact,
  formatBytes,
  MemoryAnalysisDriver,
  serializeLogsExport,
  type LogsExportPayload,
} from "../../src/ts/analysis/storage";
import { generateUlid } from "../../src/ts/analysis/ulid";

function makeSampleLog(overrides?: Partial<RawLogV1_1>): RawLogV1_1 {
  return {
    v: "1.1",
    logId: generateUlid(overrides?.startedAt ?? 1795900000000),
    aborted: false,
    startedAt: 1795900000000,
    appVersion: "26.43.0",
    clock: "event.timeStamp",
    previewMs: 320.5,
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
      layout: "qwerty",
      targetWpm: 240,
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

describe("analysis/storage", () => {
  it("saves valid logs, rejects invalid logs, and incrementally caches stats identical to rebuild", async () => {
    const driver = new MemoryAnalysisDriver();
    const storage = createAnalysisStorage(driver);

    // Reject invalid log
    const badResult = await storage.saveLog({
      ...makeSampleLog(),
      clock: "performance.now" as unknown as "event.timeStamp",
    });
    expect(badResult).toBe(false);

    const log1 = makeSampleLog({ startedAt: 1795900001000 });
    const log2 = makeSampleLog({
      startedAt: 1795900002000,
      aborted: true,
      abortedAt: 220,
      goal: {
        id: "goal_time60",
        mode: "time",
        mode2: 60,
        language: "english",
        kind: "sustained",
      },
    });
    const log3 = makeSampleLog({ startedAt: 1795900003000 });

    expect(await storage.saveLog(log1)).toBe(true);
    expect(await storage.saveLog(log2)).toBe(true);
    expect(await storage.saveLog(log3)).toBe(true);

    const incrementalAll = await storage.getCachedStats();
    const incrementalGoal1 = await storage.getCachedStats("goal_words10");
    const incrementalGoal2 = await storage.getCachedStats("goal_time60");

    const rebuilt = await storage.rebuildAllStats();
    const rebuiltGoal1 = await storage.getCachedStats("goal_words10");
    const rebuiltGoal2 = await storage.getCachedStats("goal_time60");

    expect(rebuilt.logCount).toBe(3);
    expect(incrementalAll).toEqual(rebuilt.stats);
    expect(incrementalGoal1).toEqual(rebuiltGoal1);
    expect(incrementalGoal2).toEqual(rebuiltGoal2);

    const summary = await storage.getSummary();
    expect(summary.totalLogs).toBe(3);
    expect(summary.completedLogs).toBe(2);
    expect(summary.abortedLogs).toBe(1);
    expect(summary.totalBytes).toBeGreaterThan(0);
    expect(summary.countsByGoal).toEqual({
      goal_words10: 2,
      goal_time60: 1,
    });
  });

  it("rebuilds automatically when cache version changes", async () => {
    const driver = new MemoryAnalysisDriver();
    const storageV1 = createAnalysisStorage(driver, { cacheVersion: 1 });
    await storageV1.saveLog(makeSampleLog({ startedAt: 1795900010000 }));

    // Simulate code upgrade bumping cacheVersion to 2
    const storageV2 = createAnalysisStorage(driver, { cacheVersion: 2 });
    const stats = await storageV2.getCachedStats();
    const weekKeys = Object.keys(stats.weeks);
    expect(weekKeys.length).toBe(1);
    const weekKey = weekKeys[0];
    expect(weekKey).toBeDefined();
    expect(
      weekKey !== undefined ? stats.weeks[weekKey]?.meta.completedCount : 0,
    ).toBe(1);

    const cachedRec = await driver.getStatsCache("all");
    expect(cachedRec?.cacheVersion).toBe(2);
  });

  it("lists logs newest-first with completed/aborted/goal filters and pagination", async () => {
    const storage = createAnalysisStorage(new MemoryAnalysisDriver());
    const l1 = makeSampleLog({ startedAt: 1000, aborted: false });
    const l2 = makeSampleLog({ startedAt: 2000, aborted: true });
    const l3 = makeSampleLog({
      startedAt: 3000,
      aborted: false,
      goal: {
        id: "goal_other",
        mode: "time",
        mode2: 15,
        language: "english",
        kind: "peak",
      },
    });

    await storage.saveLog(l1);
    await storage.saveLog(l2);
    await storage.saveLog(l3);

    const page1 = await storage.listLogs({ limit: 2, offset: 0 });
    expect(page1.total).toBe(3);
    expect(page1.logs.map((l) => l.logId)).toEqual([l3.logId, l2.logId]);

    const onlyAborted = await storage.listLogs({ filter: "aborted" });
    expect(onlyAborted.total).toBe(1);
    expect(onlyAborted.logs[0]?.logId).toBe(l2.logId);

    const onlyGoal = await storage.listLogs({ goalId: "goal_other" });
    expect(onlyGoal.total).toBe(1);
    expect(onlyGoal.logs[0]?.logId).toBe(l3.logId);
  });

  it("attaches resultId and clears all logs + stats cleanly", async () => {
    const storage = createAnalysisStorage(new MemoryAnalysisDriver());
    const log = makeSampleLog();
    await storage.saveLog(log);

    expect(await storage.attachResultId(log.logId, "res_12345")).toBe(true);
    expect((await storage.getLogById(log.logId))?.resultId).toBe("res_12345");
    expect(await storage.attachResultId("missing_id", "res_12345")).toBe(false);

    await storage.clearAll();
    const summary = await storage.getSummary();
    expect(summary.totalLogs).toBe(0);
    expect(Object.keys((await storage.getCachedStats()).weeks)).toHaveLength(0);
  });

  it("serializes export backup and supports both gzip (.json.gz) and JSON fallback", async () => {
    const logs = [makeSampleLog()];
    const goals = [
      {
        id: "goal_words10",
        label: "10w English — 240 WPM Peak PB",
        mode: "words",
        mode2: 10,
        language: "english",
        targetWpm: 240,
        kind: "peak" as const,
        createdAt: 1795900000000,
      },
    ];

    const json = serializeLogsExport(logs, goals, "2026-12-03T12:00:00.000Z");
    const parsed = JSON.parse(json) as LogsExportPayload;
    expect(parsed.format).toBe("beavertype-raw-logs-export");
    expect(parsed.v).toBe("1.1");
    expect(parsed.logCount).toBe(1);
    expect(parsed.logs).toHaveLength(1);
    expect(parsed.goals).toHaveLength(1);

    // Fallback when CompressionStream is unavailable
    const fallback = await createExportArtifact(json, {
      date: new Date("2026-12-03T12:00:00.000Z"),
      compressionStreamCtor: null,
    });
    expect(fallback.compressed).toBe(false);
    expect(fallback.filename).toBe("beavertype-logs-2026-12-03.json");
    expect(fallback.blob.type).toBe("application/json");

    // Gzip path when CompressionStream is available in Node/browser
    if (typeof CompressionStream !== "undefined") {
      const gz = await createExportArtifact(json, {
        date: new Date("2026-12-03T12:00:00.000Z"),
      });
      expect(gz.compressed).toBe(true);
      expect(gz.filename).toBe("beavertype-logs-2026-12-03.json.gz");
      expect(gz.blob.type).toBe("application/gzip");
      expect(gz.byteSize).toBeGreaterThan(0);

      if (typeof DecompressionStream !== "undefined") {
        const decompressedStream = gz.blob
          .stream()
          .pipeThrough(new DecompressionStream("gzip"));
        const roundTripped = await new Response(decompressedStream).text();
        expect(roundTripped).toBe(json);
      }
    }

    expect(formatBytes(512)).toBe("512 B");
    expect(formatBytes(2048)).toBe("2.0 KB");
    expect(formatBytes(2 * 1024 * 1024)).toBe("2.00 MB");
  });

  it("preserves legacy Phase 1a logs without syncState as awaiting-consent and preserves sync metadata on attachResultId", async () => {
    const driver = new MemoryAnalysisDriver();
    const legacyLog = makeSampleLog({ startedAt: 1795900001000 });

    // Seed a Phase 1a record with no syncState field directly into the driver.
    await driver.putLog({
      logId: legacyLog.logId,
      startedAt: legacyLog.startedAt,
      aborted: 0,
      goalId: "goal_words10",
      byteSize: 512,
      log: legacyLog,
    });

    const storage = createAnalysisStorage(driver);
    const counts = await storage.getSyncCounts();
    expect(counts).toEqual({
      pending: 0,
      synced: 0,
      localOnly: 0,
      awaitingConsent: 1,
    });

    const awaiting = await storage.getLogRecordsBySyncState("awaiting-consent");
    expect(awaiting.map((r) => r.logId)).toEqual([legacyLog.logId]);

    // Save a signed-in pending log and verify attachResultId keeps syncState intact.
    const signedInLog = makeSampleLog({ startedAt: 1795900002000 });
    await storage.saveLog(signedInLog, { syncState: "pending" });
    await storage.attachResultId(signedInLog.logId, "res_attached");
    const pendingAfter = await storage.getLogRecordsBySyncState("pending");
    expect(pendingAfter).toHaveLength(1);
    expect(pendingAfter[0]?.log.resultId).toBe("res_attached");
  });

  it("imports cloud batches with deduplication and incremental WindowedStats matching rebuild", async () => {
    const driver = new MemoryAnalysisDriver();
    const storage = createAnalysisStorage(driver);

    const localLog = makeSampleLog({ startedAt: 1795900001000 });
    const remoteOnly1 = makeSampleLog({ startedAt: 1795900002000 });
    const remoteOnly2 = makeSampleLog({
      startedAt: 1795900003000,
      aborted: true,
      abortedAt: 200,
    });

    await storage.saveLog(localLog, { syncState: "pending" });

    const imported = await storage.importCloudBatchLogs(
      [localLog, remoteOnly1, remoteOnly2, remoteOnly1],
      generateUlid(1795900005000),
      1795900005000,
    );
    expect(imported).toEqual({ importedCount: 2, skippedCount: 2 });

    // Local log that matched the cloud batch is reconciled to synced without double-counting stats.
    const counts = await storage.getSyncCounts();
    expect(counts).toEqual({
      pending: 0,
      synced: 3,
      localOnly: 0,
      awaitingConsent: 0,
    });

    const incrementalAll = await storage.getCachedStats();
    const incrementalGoal = await storage.getCachedStats("goal_words10");
    const rebuilt = await storage.rebuildAllStats();
    const rebuiltGoal = await storage.getCachedStats("goal_words10");

    expect(rebuilt.logCount).toBe(3);
    expect(incrementalAll).toEqual(rebuilt.stats);
    expect(incrementalGoal).toEqual(rebuiltGoal);
  });
});
