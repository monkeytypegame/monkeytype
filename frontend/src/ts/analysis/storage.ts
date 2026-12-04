import {
  accumulate,
  align,
  createEmptyStats,
  validateRawLogV1_1,
  type RawLogV1_1,
  type WindowedStats,
} from "@monkeytype/analysis";
import { openDB, type DBSchema, type IDBPDatabase } from "idb";
import { createSignal } from "solid-js";
import type { LocalGoal } from "./goals";

export const ANALYSIS_DB_NAME = "beavertype-analysis";
export const ANALYSIS_DB_VERSION = 2;
export const STATS_CACHE_VERSION = 1;
export const ALL_STATS_SCOPE = "all";

export function goalStatsScope(goalId: string): string {
  return `goal:${goalId}`;
}

export type LogSyncState =
  | "pending"
  | "synced"
  | "local-only"
  | "awaiting-consent";

export function normalizeLogSyncState(
  state: LogSyncState | undefined,
): LogSyncState {
  return state ?? "awaiting-consent";
}

export type StoredLogRecord = {
  logId: string;
  startedAt: number;
  /** IndexedDB does not allow boolean index keys: 0 = completed, 1 = aborted. */
  aborted: 0 | 1;
  goalId: string;
  byteSize: number;
  log: RawLogV1_1;
  /** Phase 1b sync metadata. Undefined on pre-existing Phase 1a records (treated as "awaiting-consent"). */
  syncState?: LogSyncState;
  batchId?: string;
  syncedAt?: number;
};

export type CachedStatsRecord = {
  scope: string;
  cacheVersion: number;
  logCount: number;
  updatedAt: number;
  stats: WindowedStats;
};

export type SyncMetaRecord = {
  key: string;
  value: unknown;
};

export type LogFilter = "all" | "completed" | "aborted";

export type ListLogsOptions = {
  filter?: LogFilter;
  goalId?: string | null;
  offset?: number;
  limit?: number;
};

export type ListLogsResult = {
  logs: RawLogV1_1[];
  total: number;
};

export type StorageSummary = {
  totalLogs: number;
  completedLogs: number;
  abortedLogs: number;
  totalBytes: number;
  countsByGoal: Record<string, number>;
};

export type SyncCounts = {
  pending: number;
  synced: number;
  localOnly: number;
  awaitingConsent: number;
};

export type SaveLogOptions = {
  syncState?: LogSyncState;
  batchId?: string;
  syncedAt?: number;
};

export type ImportCloudBatchResult = {
  importedCount: number;
  skippedCount: number;
};

export type LogsExportPayload = {
  format: "beavertype-raw-logs-export";
  v: "1.1";
  exportedAt: string;
  logCount: number;
  goals: LocalGoal[];
  logs: RawLogV1_1[];
};

export type ExportArtifact = {
  blob: Blob;
  filename: string;
  compressed: boolean;
  byteSize: number;
};

type AnalysisDbSchema = DBSchema & {
  logs: {
    key: string;
    value: StoredLogRecord;
    indexes: {
      "by-startedAt": number;
      "by-aborted": 0 | 1;
      "by-goalId": string;
      "by-syncState": LogSyncState;
    };
  };
  statsCache: {
    key: string;
    value: CachedStatsRecord;
  };
  syncMeta: {
    key: string;
    value: SyncMetaRecord;
  };
};

export type AnalysisStorageDriver = {
  putLog(record: StoredLogRecord): Promise<void>;
  putLogs?(records: StoredLogRecord[]): Promise<void>;
  getLog(logId: string): Promise<StoredLogRecord | undefined>;
  getAllLogs(): Promise<StoredLogRecord[]>;
  getStatsCache(scope: string): Promise<CachedStatsRecord | undefined>;
  putStatsCache(record: CachedStatsRecord): Promise<void>;
  replaceAllStatsCaches(records: CachedStatsRecord[]): Promise<void>;
  getSyncMeta(key: string): Promise<unknown>;
  putSyncMeta(key: string, value: unknown): Promise<void>;
  deleteSyncMeta(key: string): Promise<void>;
  clearAll(): Promise<void>;
};

function estimateByteSize(value: unknown): number {
  const json = JSON.stringify(value);
  if (typeof TextEncoder !== "undefined") {
    return new TextEncoder().encode(json).byteLength;
  }
  return json.length * 2;
}

function toStoredRecord(
  log: RawLogV1_1,
  syncMeta?: {
    syncState?: LogSyncState;
    batchId?: string;
    syncedAt?: number;
  },
): StoredLogRecord {
  const record: StoredLogRecord = {
    logId: log.logId,
    startedAt: log.startedAt,
    aborted: log.aborted ? 1 : 0,
    goalId: log.goal.id ?? "",
    byteSize: estimateByteSize(log),
    log,
    syncState: normalizeLogSyncState(syncMeta?.syncState),
  };
  if (syncMeta?.batchId !== undefined) {
    record.batchId = syncMeta.batchId;
  }
  if (syncMeta?.syncedAt !== undefined) {
    record.syncedAt = syncMeta.syncedAt;
  }
  return record;
}

export class IndexedDbAnalysisDriver implements AnalysisStorageDriver {
  private dbPromise: Promise<IDBPDatabase<AnalysisDbSchema>> | null = null;
  private readonly dbName: string;

  constructor(dbName: string = ANALYSIS_DB_NAME) {
    this.dbName = dbName;
  }

  private async getDb(): Promise<IDBPDatabase<AnalysisDbSchema>> {
    this.dbPromise ??= openDB<AnalysisDbSchema>(
      this.dbName,
      ANALYSIS_DB_VERSION,
      {
        upgrade(db, oldVersion, _newVersion, transaction) {
          if (oldVersion < 1) {
            if (!db.objectStoreNames.contains("logs")) {
              const logsStore = db.createObjectStore("logs", {
                keyPath: "logId",
              });
              logsStore.createIndex("by-startedAt", "startedAt");
              logsStore.createIndex("by-aborted", "aborted");
              logsStore.createIndex("by-goalId", "goalId");
              logsStore.createIndex("by-syncState", "syncState");
            }
            if (!db.objectStoreNames.contains("statsCache")) {
              db.createObjectStore("statsCache", { keyPath: "scope" });
            }
          }
          if (oldVersion < 2) {
            // Non-breaking upgrade from Phase 1a (v1): preserve every existing log record.
            if (db.objectStoreNames.contains("logs")) {
              const logsStore = transaction.objectStore("logs");
              if (!logsStore.indexNames.contains("by-syncState")) {
                logsStore.createIndex("by-syncState", "syncState");
              }
            }
            if (!db.objectStoreNames.contains("syncMeta")) {
              db.createObjectStore("syncMeta", { keyPath: "key" });
            }
          }
        },
      },
    );
    return this.dbPromise;
  }

  async putLog(record: StoredLogRecord): Promise<void> {
    const db = await this.getDb();
    await db.put("logs", record);
  }

  async putLogs(records: StoredLogRecord[]): Promise<void> {
    if (records.length === 0) return;
    const db = await this.getDb();
    const tx = db.transaction("logs", "readwrite");
    for (const record of records) {
      await tx.store.put(record);
    }
    await tx.done;
  }

  async getLog(logId: string): Promise<StoredLogRecord | undefined> {
    const db = await this.getDb();
    return db.get("logs", logId);
  }

  async getAllLogs(): Promise<StoredLogRecord[]> {
    const db = await this.getDb();
    return db.getAllFromIndex("logs", "by-startedAt");
  }

  async getStatsCache(scope: string): Promise<CachedStatsRecord | undefined> {
    const db = await this.getDb();
    return db.get("statsCache", scope);
  }

  async putStatsCache(record: CachedStatsRecord): Promise<void> {
    const db = await this.getDb();
    await db.put("statsCache", record);
  }

  async replaceAllStatsCaches(records: CachedStatsRecord[]): Promise<void> {
    const db = await this.getDb();
    const tx = db.transaction("statsCache", "readwrite");
    await tx.store.clear();
    for (const record of records) {
      await tx.store.put(record);
    }
    await tx.done;
  }

  async getSyncMeta(key: string): Promise<unknown> {
    const db = await this.getDb();
    const rec = await db.get("syncMeta", key);
    return rec?.value;
  }

  async putSyncMeta(key: string, value: unknown): Promise<void> {
    const db = await this.getDb();
    await db.put("syncMeta", { key, value });
  }

  async deleteSyncMeta(key: string): Promise<void> {
    const db = await this.getDb();
    await db.delete("syncMeta", key);
  }

  async clearAll(): Promise<void> {
    const db = await this.getDb();
    const tx = db.transaction(["logs", "statsCache", "syncMeta"], "readwrite");
    await tx.objectStore("logs").clear();
    await tx.objectStore("statsCache").clear();
    await tx.objectStore("syncMeta").clear();
    await tx.done;
  }
}

export class MemoryAnalysisDriver implements AnalysisStorageDriver {
  private logs = new Map<string, StoredLogRecord>();
  private caches = new Map<string, CachedStatsRecord>();
  private syncMeta = new Map<string, unknown>();

  async putLog(record: StoredLogRecord): Promise<void> {
    this.logs.set(record.logId, structuredClone(record));
  }

  async putLogs(records: StoredLogRecord[]): Promise<void> {
    for (const record of records) {
      this.logs.set(record.logId, structuredClone(record));
    }
  }

  async getLog(logId: string): Promise<StoredLogRecord | undefined> {
    const found = this.logs.get(logId);
    return found === undefined ? undefined : structuredClone(found);
  }

  async getAllLogs(): Promise<StoredLogRecord[]> {
    return Array.from(this.logs.values())
      .sort((a, b) => a.startedAt - b.startedAt)
      .map((r) => structuredClone(r));
  }

  async getStatsCache(scope: string): Promise<CachedStatsRecord | undefined> {
    const found = this.caches.get(scope);
    return found === undefined ? undefined : structuredClone(found);
  }

  async putStatsCache(record: CachedStatsRecord): Promise<void> {
    this.caches.set(record.scope, structuredClone(record));
  }

  async replaceAllStatsCaches(records: CachedStatsRecord[]): Promise<void> {
    this.caches.clear();
    for (const record of records) {
      this.caches.set(record.scope, structuredClone(record));
    }
  }

  async getSyncMeta(key: string): Promise<unknown> {
    const found = this.syncMeta.get(key);
    return found === undefined ? undefined : structuredClone(found);
  }

  async putSyncMeta(key: string, value: unknown): Promise<void> {
    this.syncMeta.set(key, structuredClone(value));
  }

  async deleteSyncMeta(key: string): Promise<void> {
    this.syncMeta.delete(key);
  }

  async clearAll(): Promise<void> {
    this.logs.clear();
    this.caches.clear();
    this.syncMeta.clear();
  }
}

export type AnalysisStorage = {
  saveLog(log: RawLogV1_1, options?: SaveLogOptions): Promise<boolean>;
  importCloudBatchLogs(
    logs: readonly RawLogV1_1[],
    batchId: string,
    syncedAt: number,
  ): Promise<ImportCloudBatchResult>;
  attachResultId(logId: string, resultId: string): Promise<boolean>;
  getLogById(logId: string): Promise<RawLogV1_1 | null>;
  getAllLogs(): Promise<RawLogV1_1[]>;
  getAllLogRecords(): Promise<StoredLogRecord[]>;
  getLogRecordsBySyncState(state: LogSyncState): Promise<StoredLogRecord[]>;
  getSyncCounts(): Promise<SyncCounts>;
  markLogsSynced(
    logIds: readonly string[],
    batchId: string,
    syncedAt: number,
  ): Promise<number>;
  transitionSyncState(
    from: LogSyncState | readonly LogSyncState[],
    to: LogSyncState,
    options?: { clearBatchMeta?: boolean },
  ): Promise<number>;
  getDownloadedBatchIds(uid: string): Promise<string[]>;
  addDownloadedBatchIds(
    uid: string,
    batchIds: readonly string[],
  ): Promise<void>;
  clearDownloadedBatchIds(uid: string): Promise<void>;
  listLogs(options?: ListLogsOptions): Promise<ListLogsResult>;
  getCachedStats(goalId?: string | null): Promise<WindowedStats>;
  rebuildAllStats(): Promise<{ logCount: number; stats: WindowedStats }>;
  getSummary(): Promise<StorageSummary>;
  clearAll(): Promise<void>;
};

const [storageRevision, setStorageRevision] = createSignal(0);

export function getAnalysisStorageRevision(): number {
  return storageRevision();
}

function bumpStorageRevision(): void {
  setStorageRevision((rev) => rev + 1);
}

function downloadedBatchesKey(uid: string): string {
  return `downloadedBatches:${uid}`;
}

export function createAnalysisStorage(
  driver: AnalysisStorageDriver,
  options?: { onChange?: () => void; cacheVersion?: number },
): AnalysisStorage {
  const cacheVersion = options?.cacheVersion ?? STATS_CACHE_VERSION;
  const notify = (): void => {
    options?.onChange?.();
  };

  async function writeLogsBatch(records: StoredLogRecord[]): Promise<void> {
    if (records.length === 0) return;
    if (driver.putLogs !== undefined) {
      await driver.putLogs(records);
      return;
    }
    for (const rec of records) {
      await driver.putLog(rec);
    }
  }

  async function rebuildAllStats(): Promise<{
    logCount: number;
    stats: WindowedStats;
  }> {
    const records = await driver.getAllLogs();
    let allStats = createEmptyStats();
    let validCount = 0;

    const goalStatsMap = new Map<
      string,
      { stats: WindowedStats; count: number }
    >();

    for (const record of records) {
      const validated = validateRawLogV1_1(record.log);
      if (!validated.ok) continue;
      const aligned = align(validated.value);
      allStats = accumulate(aligned, allStats);
      validCount += 1;

      const gId = validated.value.goal.id;
      if (gId !== undefined && gId !== "") {
        const prev = goalStatsMap.get(gId);
        goalStatsMap.set(gId, {
          stats: accumulate(aligned, prev?.stats),
          count: (prev?.count ?? 0) + 1,
        });
      }
    }

    const now = Date.now();
    const cacheRecords: CachedStatsRecord[] = [
      {
        scope: ALL_STATS_SCOPE,
        cacheVersion,
        logCount: validCount,
        updatedAt: now,
        stats: allStats,
      },
    ];

    for (const [gId, entry] of goalStatsMap) {
      cacheRecords.push({
        scope: goalStatsScope(gId),
        cacheVersion,
        logCount: entry.count,
        updatedAt: now,
        stats: entry.stats,
      });
    }

    await driver.replaceAllStatsCaches(cacheRecords);
    notify();
    return { logCount: validCount, stats: allStats };
  }

  async function saveLog(
    log: RawLogV1_1,
    saveOptions?: SaveLogOptions,
  ): Promise<boolean> {
    const validated = validateRawLogV1_1(log);
    if (!validated.ok) {
      console.error("Refusing to persist invalid RawLogV1_1", validated.issues);
      return false;
    }

    const validLog = validated.value;
    const existing = await driver.getLog(validLog.logId);
    const syncState =
      saveOptions?.syncState ??
      (existing !== undefined
        ? normalizeLogSyncState(existing.syncState)
        : "awaiting-consent");
    const batchId = saveOptions?.batchId ?? existing?.batchId;
    const syncedAt = saveOptions?.syncedAt ?? existing?.syncedAt;
    const record = toStoredRecord(validLog, { syncState, batchId, syncedAt });
    await driver.putLog(record);

    // If overwriting an existing logId, rebuild stats so counts aren't double-counted.
    if (existing !== undefined) {
      await rebuildAllStats();
      return true;
    }

    const aligned = align(validLog);
    const allCache = await driver.getStatsCache(ALL_STATS_SCOPE);
    if (allCache === undefined || allCache.cacheVersion !== cacheVersion) {
      await rebuildAllStats();
      return true;
    }

    const now = Date.now();
    await driver.putStatsCache({
      scope: ALL_STATS_SCOPE,
      cacheVersion,
      logCount: allCache.logCount + 1,
      updatedAt: now,
      stats: accumulate(aligned, allCache.stats),
    });

    const gId = validLog.goal.id;
    if (gId !== undefined && gId !== "") {
      const scope = goalStatsScope(gId);
      const goalCache = await driver.getStatsCache(scope);
      if (goalCache !== undefined && goalCache.cacheVersion !== cacheVersion) {
        await rebuildAllStats();
        return true;
      }
      await driver.putStatsCache({
        scope,
        cacheVersion,
        logCount: (goalCache?.logCount ?? 0) + 1,
        updatedAt: now,
        stats: accumulate(aligned, goalCache?.stats),
      });
    }

    notify();
    return true;
  }

  async function importCloudBatchLogs(
    logs: readonly RawLogV1_1[],
    batchId: string,
    syncedAt: number,
  ): Promise<ImportCloudBatchResult> {
    let importedCount = 0;
    let skippedCount = 0;
    const seenInBatch = new Set<string>();
    const recordsToWrite: StoredLogRecord[] = [];
    const newlyAddedLogs: RawLogV1_1[] = [];

    for (const candidate of logs) {
      const validated = validateRawLogV1_1(candidate);
      if (!validated.ok) {
        skippedCount += 1;
        continue;
      }
      const validLog = validated.value;
      if (seenInBatch.has(validLog.logId)) {
        skippedCount += 1;
        continue;
      }
      seenInBatch.add(validLog.logId);

      const existing = await driver.getLog(validLog.logId);
      if (existing !== undefined) {
        skippedCount += 1;
        // If local copy was still pending/awaiting-consent, reconcile it as synced
        // without touching stats (already accumulated).
        const existingState = normalizeLogSyncState(existing.syncState);
        if (existingState !== "synced") {
          recordsToWrite.push({
            ...existing,
            syncState: "synced",
            batchId,
            syncedAt,
          });
        }
        continue;
      }

      recordsToWrite.push(
        toStoredRecord(validLog, {
          syncState: "synced",
          batchId,
          syncedAt,
        }),
      );
      newlyAddedLogs.push(validLog);
      importedCount += 1;
    }

    if (recordsToWrite.length === 0) {
      return { importedCount, skippedCount };
    }

    await writeLogsBatch(recordsToWrite);

    if (newlyAddedLogs.length === 0) {
      notify();
      return { importedCount, skippedCount };
    }

    const allCache = await driver.getStatsCache(ALL_STATS_SCOPE);
    if (allCache === undefined || allCache.cacheVersion !== cacheVersion) {
      await rebuildAllStats();
      return { importedCount, skippedCount };
    }

    let updatedAllStats = allCache.stats;
    let updatedAllCount = allCache.logCount;
    const goalUpdates = new Map<
      string,
      { stats: WindowedStats; logCount: number }
    >();
    let needsFullRebuild = false;

    for (const validLog of newlyAddedLogs) {
      const aligned = align(validLog);
      updatedAllStats = accumulate(aligned, updatedAllStats);
      updatedAllCount += 1;

      const gId = validLog.goal.id;
      if (gId !== undefined && gId !== "") {
        let entry = goalUpdates.get(gId);
        if (entry === undefined) {
          const existingGoalCache = await driver.getStatsCache(
            goalStatsScope(gId),
          );
          if (
            existingGoalCache !== undefined &&
            existingGoalCache.cacheVersion !== cacheVersion
          ) {
            needsFullRebuild = true;
            break;
          }
          entry = {
            stats: existingGoalCache?.stats ?? createEmptyStats(),
            logCount: existingGoalCache?.logCount ?? 0,
          };
        }
        goalUpdates.set(gId, {
          stats: accumulate(aligned, entry.stats),
          logCount: entry.logCount + 1,
        });
      }
    }

    if (needsFullRebuild) {
      await rebuildAllStats();
      return { importedCount, skippedCount };
    }

    const now = Date.now();
    await driver.putStatsCache({
      scope: ALL_STATS_SCOPE,
      cacheVersion,
      logCount: updatedAllCount,
      updatedAt: now,
      stats: updatedAllStats,
    });
    for (const [gId, entry] of goalUpdates) {
      await driver.putStatsCache({
        scope: goalStatsScope(gId),
        cacheVersion,
        logCount: entry.logCount,
        updatedAt: now,
        stats: entry.stats,
      });
    }

    notify();
    return { importedCount, skippedCount };
  }

  async function attachResultId(
    logId: string,
    resultId: string,
  ): Promise<boolean> {
    if (logId === "" || resultId === "") return false;
    const existing = await driver.getLog(logId);
    if (existing === undefined) return false;
    const updatedLog: RawLogV1_1 = {
      ...existing.log,
      resultId,
    };
    await driver.putLog(
      toStoredRecord(updatedLog, {
        syncState: existing.syncState,
        batchId: existing.batchId,
        syncedAt: existing.syncedAt,
      }),
    );
    notify();
    return true;
  }

  async function getLogById(logId: string): Promise<RawLogV1_1 | null> {
    const rec = await driver.getLog(logId);
    return rec?.log ?? null;
  }

  async function getAllLogs(): Promise<RawLogV1_1[]> {
    const records = await driver.getAllLogs();
    return records.map((r) => r.log);
  }

  async function getAllLogRecords(): Promise<StoredLogRecord[]> {
    const records = await driver.getAllLogs();
    return records.map((rec) => ({
      ...rec,
      syncState: normalizeLogSyncState(rec.syncState),
    }));
  }

  async function getLogRecordsBySyncState(
    state: LogSyncState,
  ): Promise<StoredLogRecord[]> {
    const records = await driver.getAllLogs();
    return records
      .filter((rec) => normalizeLogSyncState(rec.syncState) === state)
      .map((rec) => ({
        ...rec,
        syncState: normalizeLogSyncState(rec.syncState),
      }));
  }

  async function getSyncCounts(): Promise<SyncCounts> {
    const records = await driver.getAllLogs();
    const counts: SyncCounts = {
      pending: 0,
      synced: 0,
      localOnly: 0,
      awaitingConsent: 0,
    };
    for (const rec of records) {
      const state = normalizeLogSyncState(rec.syncState);
      if (state === "pending") counts.pending += 1;
      else if (state === "synced") counts.synced += 1;
      else if (state === "local-only") counts.localOnly += 1;
      else counts.awaitingConsent += 1;
    }
    return counts;
  }

  async function markLogsSynced(
    logIds: readonly string[],
    batchId: string,
    syncedAt: number,
  ): Promise<number> {
    if (logIds.length === 0) return 0;
    const updates: StoredLogRecord[] = [];
    for (const logId of logIds) {
      const existing = await driver.getLog(logId);
      if (existing === undefined) continue;
      updates.push({
        ...existing,
        syncState: "synced",
        batchId,
        syncedAt,
      });
    }
    if (updates.length === 0) return 0;
    await writeLogsBatch(updates);
    notify();
    return updates.length;
  }

  async function transitionSyncState(
    from: LogSyncState | readonly LogSyncState[],
    to: LogSyncState,
    transitionOptions?: { clearBatchMeta?: boolean },
  ): Promise<number> {
    const fromSet = new Set<LogSyncState>(Array.isArray(from) ? from : [from]);
    const records = await driver.getAllLogs();
    const updates: StoredLogRecord[] = [];
    for (const rec of records) {
      const current = normalizeLogSyncState(rec.syncState);
      if (!fromSet.has(current)) continue;
      const next: StoredLogRecord = {
        ...rec,
        syncState: to,
      };
      if (transitionOptions?.clearBatchMeta === true) {
        delete next.batchId;
        delete next.syncedAt;
      }
      updates.push(next);
    }
    if (updates.length === 0) return 0;
    await writeLogsBatch(updates);
    notify();
    return updates.length;
  }

  async function getDownloadedBatchIds(uid: string): Promise<string[]> {
    if (uid === "") return [];
    const stored = await driver.getSyncMeta(downloadedBatchesKey(uid));
    if (!Array.isArray(stored)) return [];
    return stored.filter((id): id is string => typeof id === "string");
  }

  async function addDownloadedBatchIds(
    uid: string,
    batchIds: readonly string[],
  ): Promise<void> {
    if (uid === "" || batchIds.length === 0) return;
    const existing = await getDownloadedBatchIds(uid);
    const merged = new Set(existing);
    let added = false;
    for (const id of batchIds) {
      if (!merged.has(id)) {
        merged.add(id);
        added = true;
      }
    }
    if (added) {
      await driver.putSyncMeta(downloadedBatchesKey(uid), Array.from(merged));
    }
  }

  async function clearDownloadedBatchIds(uid: string): Promise<void> {
    if (uid === "") return;
    await driver.deleteSyncMeta(downloadedBatchesKey(uid));
  }

  async function listLogs(opts: ListLogsOptions = {}): Promise<ListLogsResult> {
    const { filter = "all", goalId = null, offset = 0, limit = 25 } = opts;
    const records = await driver.getAllLogs();

    // Newest first (startedAt descending, logId tie-breaker).
    const sortedDesc = [...records].sort((a, b) => {
      if (b.startedAt !== a.startedAt) return b.startedAt - a.startedAt;
      return b.logId.localeCompare(a.logId);
    });

    const filtered = sortedDesc.filter((rec) => {
      if (filter === "completed" && rec.aborted !== 0) return false;
      if (filter === "aborted" && rec.aborted !== 1) return false;
      if (goalId !== null && goalId !== "" && rec.goalId !== goalId) {
        return false;
      }
      return true;
    });

    const slice = filtered
      .slice(Math.max(0, offset), Math.max(0, offset) + Math.max(0, limit))
      .map((r) => r.log);

    return {
      logs: slice,
      total: filtered.length,
    };
  }

  async function getCachedStats(
    goalId?: string | null,
  ): Promise<WindowedStats> {
    const allCache = await driver.getStatsCache(ALL_STATS_SCOPE);
    if (allCache === undefined || allCache.cacheVersion !== cacheVersion) {
      const rebuilt = await rebuildAllStats();
      if (goalId === undefined || goalId === null || goalId === "") {
        return rebuilt.stats;
      }
      const goalCache = await driver.getStatsCache(goalStatsScope(goalId));
      return goalCache?.stats ?? createEmptyStats();
    }

    if (goalId === undefined || goalId === null || goalId === "") {
      return allCache.stats;
    }

    const goalCache = await driver.getStatsCache(goalStatsScope(goalId));
    if (goalCache !== undefined && goalCache.cacheVersion !== cacheVersion) {
      await rebuildAllStats();
      const refreshed = await driver.getStatsCache(goalStatsScope(goalId));
      return refreshed?.stats ?? createEmptyStats();
    }
    return goalCache?.stats ?? createEmptyStats();
  }

  async function getSummary(): Promise<StorageSummary> {
    const records = await driver.getAllLogs();
    let completedLogs = 0;
    let abortedLogs = 0;
    let totalBytes = 0;
    const countsByGoal: Record<string, number> = {};

    for (const rec of records) {
      if (rec.aborted === 1) {
        abortedLogs += 1;
      } else {
        completedLogs += 1;
      }
      totalBytes += rec.byteSize;
      if (rec.goalId !== "") {
        countsByGoal[rec.goalId] = (countsByGoal[rec.goalId] ?? 0) + 1;
      }
    }

    return {
      totalLogs: records.length,
      completedLogs,
      abortedLogs,
      totalBytes,
      countsByGoal,
    };
  }

  async function clearAll(): Promise<void> {
    await driver.clearAll();
    notify();
  }

  return {
    saveLog,
    importCloudBatchLogs,
    attachResultId,
    getLogById,
    getAllLogs,
    getAllLogRecords,
    getLogRecordsBySyncState,
    getSyncCounts,
    markLogsSynced,
    transitionSyncState,
    getDownloadedBatchIds,
    addDownloadedBatchIds,
    clearDownloadedBatchIds,
    listLogs,
    getCachedStats,
    rebuildAllStats,
    getSummary,
    clearAll,
  };
}

function createDefaultDriver(): AnalysisStorageDriver {
  if (typeof indexedDB !== "undefined") {
    return new IndexedDbAnalysisDriver();
  }
  return new MemoryAnalysisDriver();
}

export const analysisStorage: AnalysisStorage = createAnalysisStorage(
  createDefaultDriver(),
  { onChange: bumpStorageRevision },
);

export function serializeLogsExport(
  logs: readonly RawLogV1_1[],
  goals: readonly LocalGoal[],
  exportedAt: string = new Date().toISOString(),
): string {
  const payload: LogsExportPayload = {
    format: "beavertype-raw-logs-export",
    v: "1.1",
    exportedAt,
    logCount: logs.length,
    goals: [...goals],
    logs: [...logs],
  };
  return JSON.stringify(payload);
}

function formatDateSlug(date: Date): string {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, "0");
  const d = String(date.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

/**
 * Packages exported raw logs JSON as `.json.gz` using CompressionStream("gzip")
 * when supported by the runtime, falling back to plain `.json` otherwise.
 */
export async function createExportArtifact(
  jsonString: string,
  options?: {
    date?: Date;
    compressionStreamCtor?: typeof CompressionStream | null;
  },
): Promise<ExportArtifact> {
  const dateSlug = formatDateSlug(options?.date ?? new Date());
  const baseName = `beavertype-logs-${dateSlug}`;

  const StreamCtor =
    options?.compressionStreamCtor !== undefined
      ? options.compressionStreamCtor
      : typeof CompressionStream !== "undefined"
        ? CompressionStream
        : null;

  if (StreamCtor !== null && typeof Response !== "undefined") {
    try {
      const encoded = new TextEncoder().encode(jsonString);
      const stream = new Blob([encoded])
        .stream()
        .pipeThrough(new StreamCtor("gzip"));
      const compressedBuffer = await new Response(stream).arrayBuffer();
      const blob = new Blob([compressedBuffer], { type: "application/gzip" });
      return {
        blob,
        filename: `${baseName}.json.gz`,
        compressed: true,
        byteSize: blob.size,
      };
    } catch {
      // Fall through to uncompressed JSON backup.
    }
  }

  const blob = new Blob([jsonString], { type: "application/json" });
  return {
    blob,
    filename: `${baseName}.json`,
    compressed: false,
    byteSize: blob.size,
  };
}

export async function exportAndDownloadLogs(
  goals: readonly LocalGoal[],
  storage: AnalysisStorage = analysisStorage,
): Promise<ExportArtifact> {
  const logs = await storage.getAllLogs();
  const json = serializeLogsExport(logs, goals);
  const artifact = await createExportArtifact(json);

  const url = URL.createObjectURL(artifact.blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = artifact.filename;
  a.style.display = "none";
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);

  return artifact;
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}
