import type { RawLogV1_1 } from "@monkeytype/analysis";
import type {
  DeleteKeystrokeLogsResponse,
  GetKeystrokeLogGoalsResponse,
  KeystrokeLogBatchMeta,
  KeystrokeLogGoalsPayload,
  ListKeystrokeLogBatchesResponse,
  UploadKeystrokeLogBatchResponse,
} from "@monkeytype/contracts/keystroke-logs";
import { createRoot, createSignal } from "solid-js";
import { envConfig } from "virtual:env-config";
import { getAuthToken } from "../auth/actions";
import { getUserId } from "../auth/state";
import { createEffectOn } from "../hooks/effects";
import { keystrokeCapture } from "./capture";
import {
  applySyncedGoals,
  getGoalsSyncPayload,
  subscribeGoalsChanged,
} from "./goals";
import {
  analysisStorage,
  type AnalysisStorage,
  type StoredLogRecord,
} from "./storage";
import { generateUlid } from "./ulid";

export const MAX_LOGS_PER_UPLOAD_BATCH = 50;
export const AUTO_FLUSH_LOG_THRESHOLD = 10;
export const AUTO_FLUSH_DEBOUNCE_MS = 30_000;
export const GOALS_PUSH_DEBOUNCE_MS = 2_000;
export const KEEPALIVE_MAX_BYTES = 60_000;
export const BASE_RETRY_DELAY_MS = 5_000;
export const MAX_RETRY_DELAY_MS = 60_000;

export type CloudSyncPhase = "signed-out" | "idle" | "syncing" | "error";

export type CloudSyncStatus = {
  phase: CloudSyncPhase;
  uid: string | null;
  awaitingConsentCount: number;
  pendingCount: number;
  syncedCount: number;
  localOnlyCount: number;
  cloudBatchCount: number;
  lastSyncedAt: number | null;
  lastError: string | null;
};

export type CloudBatchPayload = {
  v: "1.1";
  batchId: string;
  uploadedAt: number;
  logs: RawLogV1_1[];
};

export type FlushResult = {
  uploadedBatches: number;
  uploadedLogs: number;
  failed: boolean;
};

export type SyncDownResult = {
  fetchedBatches: number;
  importedLogs: number;
  skippedLogs: number;
  cloudBatchCount: number;
};

export type DeleteCloudLogsResult = {
  deletedCount: number;
};

export type CloudSyncGoalsAdapter = {
  getLocal: () => KeystrokeLogGoalsPayload;
  applyRemote: (payload: KeystrokeLogGoalsPayload) => void;
};

export type CloudSyncDeps = {
  storage: AnalysisStorage;
  getUid: () => string | null;
  getIdToken: () => Promise<string | null>;
  backendUrl: string;
  clientVersion: string;
  fetchImpl?: typeof fetch;
  compressionStreamCtor?: typeof CompressionStream | null;
  nowMs?: () => number;
  goals?: CloudSyncGoalsAdapter;
  autoFlushThreshold?: number;
  autoFlushDebounceMs?: number;
  goalsPushDebounceMs?: number;
  baseRetryDelayMs?: number;
  onStatusChange?: (status: CloudSyncStatus) => void;
};

export type CloudSyncManager = {
  getStatus(): CloudSyncStatus;
  refreshCounts(): Promise<CloudSyncStatus>;
  handleAuthChange(uid: string | null): Promise<void>;
  notifyLogSaved(): Promise<void>;
  notifyGoalsChanged(): void;
  flushPending(options?: { keepalive?: boolean }): Promise<FlushResult>;
  flushForPageHide(): Promise<FlushResult>;
  syncDown(): Promise<SyncDownResult>;
  syncNow(): Promise<{ flush: FlushResult; pull: SyncDownResult }>;
  approveLocalLogsUpload(): Promise<FlushResult>;
  keepLocalLogsOnly(): Promise<number>;
  deleteCloudLogs(options?: {
    clearLocal?: boolean;
  }): Promise<DeleteCloudLogsResult>;
  dispose(): void;
};

function createInitialStatus(uid: string | null): CloudSyncStatus {
  return {
    phase: uid === null ? "signed-out" : "idle",
    uid,
    awaitingConsentCount: 0,
    pendingCount: 0,
    syncedCount: 0,
    localOnlyCount: 0,
    cloudBatchCount: 0,
    lastSyncedAt: null,
    lastError: null,
  };
}

export async function encodeBatchPayload(
  payload: CloudBatchPayload,
  compressionStreamCtor?: typeof CompressionStream | null,
): Promise<{ bytes: Uint8Array<ArrayBuffer>; compressed: boolean }> {
  const json = JSON.stringify(payload);
  const rawBytes = new TextEncoder().encode(json);

  const StreamCtor =
    compressionStreamCtor !== undefined
      ? compressionStreamCtor
      : typeof CompressionStream !== "undefined"
        ? CompressionStream
        : null;

  if (StreamCtor !== null && typeof Response !== "undefined") {
    try {
      const stream = new Blob([rawBytes])
        .stream()
        .pipeThrough(new StreamCtor("gzip"));
      const buf = await new Response(stream).arrayBuffer();
      return { bytes: new Uint8Array(buf), compressed: true };
    } catch {
      // Fall back to plain JSON if compression fails.
    }
  }

  const copy = new Uint8Array(new ArrayBuffer(rawBytes.byteLength));
  copy.set(rawBytes);
  return { bytes: copy, compressed: false };
}

function normalizeBaseUrl(url: string): string {
  return url.endsWith("/") ? url.slice(0, -1) : url;
}

function extractErrorMessage(body: unknown, fallback: string): string {
  if (
    typeof body === "object" &&
    body !== null &&
    "message" in body &&
    typeof (body as { message?: unknown }).message === "string"
  ) {
    return (body as { message: string }).message;
  }
  return fallback;
}

function isCloudBatchPayload(value: unknown): value is CloudBatchPayload {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return false;
  }
  const obj = value as Record<string, unknown>;
  return (
    obj["v"] === "1.1" &&
    typeof obj["batchId"] === "string" &&
    typeof obj["uploadedAt"] === "number" &&
    Array.isArray(obj["logs"])
  );
}

export function createCloudSyncManager(deps: CloudSyncDeps): CloudSyncManager {
  const {
    storage,
    getUid,
    getIdToken: fetchIdToken,
    clientVersion,
    compressionStreamCtor,
  } = deps;
  const backendUrl = normalizeBaseUrl(deps.backendUrl);
  const fetchFn: typeof fetch =
    deps.fetchImpl ?? (async (...args) => fetch(...args));
  const nowMs = deps.nowMs ?? (() => Date.now());
  const goalsAdapter: CloudSyncGoalsAdapter = deps.goals ?? {
    getLocal: getGoalsSyncPayload,
    applyRemote: applySyncedGoals,
  };
  const autoFlushThreshold =
    deps.autoFlushThreshold ?? AUTO_FLUSH_LOG_THRESHOLD;
  const autoFlushDebounceMs =
    deps.autoFlushDebounceMs ?? AUTO_FLUSH_DEBOUNCE_MS;
  const goalsPushDebounceMs =
    deps.goalsPushDebounceMs ?? GOALS_PUSH_DEBOUNCE_MS;
  const baseRetryDelayMs = deps.baseRetryDelayMs ?? BASE_RETRY_DELAY_MS;

  let status: CloudSyncStatus = createInitialStatus(getUid());
  let cachedToken: string | null = null;
  let debounceTimer: ReturnType<typeof setTimeout> | null = null;
  let retryTimer: ReturnType<typeof setTimeout> | null = null;
  let goalsTimer: ReturnType<typeof setTimeout> | null = null;
  let retryAttempts = 0;
  let flushInFlight: Promise<FlushResult> | null = null;
  let syncDownInFlight: Promise<SyncDownResult> | null = null;
  let activeOps = 0;
  let disposed = false;

  function setStatus(patch: Partial<CloudSyncStatus>): CloudSyncStatus {
    status = { ...status, ...patch };
    deps.onStatusChange?.(status);
    return status;
  }

  function clearTimers(): void {
    if (debounceTimer !== null) {
      clearTimeout(debounceTimer);
      debounceTimer = null;
    }
    if (retryTimer !== null) {
      clearTimeout(retryTimer);
      retryTimer = null;
    }
    if (goalsTimer !== null) {
      clearTimeout(goalsTimer);
      goalsTimer = null;
    }
  }

  function beginOp(): void {
    activeOps += 1;
    if (getUid() !== null) {
      setStatus({ phase: "syncing" });
    }
  }

  function endOp(hadError: boolean, errorMessage?: string | null): void {
    activeOps = Math.max(0, activeOps - 1);
    const uid = getUid();
    if (uid === null) {
      setStatus({ phase: "signed-out", uid: null, lastError: null });
      return;
    }
    if (hadError) {
      setStatus({
        phase: "error",
        lastError: errorMessage ?? status.lastError ?? "Sync failed",
      });
    } else if (activeOps === 0) {
      setStatus({ phase: "idle", lastError: null });
    }
  }

  async function resolveToken(preferCached = false): Promise<string | null> {
    if (preferCached && cachedToken !== null) {
      return cachedToken;
    }
    const token = await fetchIdToken();
    if (token !== null) {
      cachedToken = token;
    }
    return token;
  }

  function scheduleRetry(): void {
    if (disposed || getUid() === null || retryTimer !== null) return;
    const delay = Math.min(
      MAX_RETRY_DELAY_MS,
      baseRetryDelayMs * 2 ** retryAttempts,
    );
    retryAttempts += 1;
    retryTimer = setTimeout(() => {
      retryTimer = null;
      if (disposed || getUid() === null) return;
      void flushPending();
    }, delay);
  }

  async function refreshCounts(): Promise<CloudSyncStatus> {
    const uid = getUid();
    const counts = await storage.getSyncCounts();
    return setStatus({
      uid,
      phase:
        uid === null
          ? "signed-out"
          : status.phase === "signed-out"
            ? "idle"
            : status.phase,
      awaitingConsentCount: counts.awaitingConsent,
      pendingCount: counts.pending,
      syncedCount: counts.synced,
      localOnlyCount: counts.localOnly,
    });
  }

  async function uploadSingleBatch(
    uid: string,
    records: StoredLogRecord[],
    options?: { keepalive?: boolean },
  ): Promise<
    | { ok: true; batchId: string; uploadedAt: number }
    | { ok: false; status: number; message: string }
  > {
    const token = await resolveToken(options?.keepalive === true);
    if (token === null) {
      return { ok: false, status: 401, message: "Missing auth token" };
    }

    const uploadedAt = nowMs();
    const batchId = generateUlid(uploadedAt);
    const payload: CloudBatchPayload = {
      v: "1.1",
      batchId,
      uploadedAt,
      logs: records.map((r) => r.log),
    };

    const { bytes, compressed } = await encodeBatchPayload(
      payload,
      compressionStreamCtor,
    );

    const headers: Record<string, string> = {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
      Accept: "application/json",
      "X-Client-Version": clientVersion,
    };
    if (compressed) {
      headers["Content-Encoding"] = "gzip";
    }

    const useKeepalive =
      options?.keepalive === true && bytes.byteLength <= KEEPALIVE_MAX_BYTES;

    try {
      const response = await fetchFn(`${backendUrl}/keystroke-logs/batches`, {
        method: "POST",
        headers,
        body: bytes,
        credentials: "include",
        ...(useKeepalive ? { keepalive: true } : {}),
      });

      if (!response.ok) {
        const body: unknown = await response.json().catch(() => null);
        return {
          ok: false,
          status: response.status,
          message: extractErrorMessage(
            body,
            `Upload failed (HTTP ${response.status})`,
          ),
        };
      }

      // Consume response body cleanly to keep connections healthy.
      const parsed = (await response
        .json()
        .catch(() => null)) as UploadKeystrokeLogBatchResponse | null;
      const confirmedBatchId = parsed?.data?.batchId ?? batchId;
      const confirmedUploadedAt = parsed?.data?.uploadedAt ?? uploadedAt;

      await storage.markLogsSynced(
        records.map((r) => r.logId),
        confirmedBatchId,
        confirmedUploadedAt,
      );
      await storage.addDownloadedBatchIds(uid, [confirmedBatchId]);
      return {
        ok: true,
        batchId: confirmedBatchId,
        uploadedAt: confirmedUploadedAt,
      };
    } catch (err) {
      const message =
        err instanceof Error ? err.message : "Network error while uploading";
      return { ok: false, status: 0, message };
    }
  }

  async function runFlushPending(options?: {
    keepalive?: boolean;
  }): Promise<FlushResult> {
    const uid = getUid();
    if (uid === null || disposed) {
      return { uploadedBatches: 0, uploadedLogs: 0, failed: false };
    }

    if (debounceTimer !== null) {
      clearTimeout(debounceTimer);
      debounceTimer = null;
    }

    const pending = await storage.getLogRecordsBySyncState("pending");
    if (pending.length === 0) {
      await refreshCounts();
      return { uploadedBatches: 0, uploadedLogs: 0, failed: false };
    }

    // Oldest first so batch ordering mirrors capture order.
    pending.sort((a, b) => {
      if (a.startedAt !== b.startedAt) return a.startedAt - b.startedAt;
      return a.logId.localeCompare(b.logId);
    });

    beginOp();
    let uploadedBatches = 0;
    let uploadedLogs = 0;
    let failed = false;
    let errorMessage: string | null = null;
    let shouldRetry = false;

    try {
      for (let i = 0; i < pending.length; i += MAX_LOGS_PER_UPLOAD_BATCH) {
        if (getUid() !== uid || disposed) break;
        const chunk = pending.slice(i, i + MAX_LOGS_PER_UPLOAD_BATCH);
        const result = await uploadSingleBatch(uid, chunk, options);
        if (!result.ok) {
          failed = true;
          errorMessage = result.message;
          // Retry on transient failures (network, 5xx, 429); don't spin on 401/422.
          shouldRetry =
            result.status === 0 ||
            result.status >= 500 ||
            result.status === 429;
          break;
        }
        uploadedBatches += 1;
        uploadedLogs += chunk.length;
        retryAttempts = 0;
        setStatus({
          cloudBatchCount: status.cloudBatchCount + 1,
          lastSyncedAt: result.uploadedAt,
        });
      }
    } finally {
      await refreshCounts();
      endOp(failed, errorMessage);
    }

    if (failed && shouldRetry && options?.keepalive !== true) {
      scheduleRetry();
    }

    return { uploadedBatches, uploadedLogs, failed };
  }

  async function flushPending(options?: {
    keepalive?: boolean;
  }): Promise<FlushResult> {
    if (getUid() === null || disposed) {
      return { uploadedBatches: 0, uploadedLogs: 0, failed: false };
    }
    if (flushInFlight !== null) {
      return flushInFlight;
    }
    const run = runFlushPending(options).finally(() => {
      if (flushInFlight === run) {
        flushInFlight = null;
      }
    });
    flushInFlight = run;
    return run;
  }

  async function flushForPageHide(): Promise<FlushResult> {
    if (getUid() === null || disposed) {
      return { uploadedBatches: 0, uploadedLogs: 0, failed: false };
    }
    return flushPending({ keepalive: true });
  }

  async function syncGoals(uid: string, token: string): Promise<void> {
    const headers: Record<string, string> = {
      Authorization: `Bearer ${token}`,
      Accept: "application/json",
      "X-Client-Version": clientVersion,
    };

    const getRes = await fetchFn(`${backendUrl}/keystroke-logs/goals`, {
      method: "GET",
      headers,
      credentials: "include",
    });
    if (!getRes.ok || getUid() !== uid) return;

    const getBody = (await getRes
      .json()
      .catch(() => null)) as GetKeystrokeLogGoalsResponse | null;
    const remote = getBody?.data ?? null;
    const local = goalsAdapter.getLocal();

    if (remote !== null) {
      if (local.updatedAt === 0 || remote.updatedAt > local.updatedAt) {
        goalsAdapter.applyRemote(remote);
        return;
      }
      if (local.updatedAt === remote.updatedAt) {
        return;
      }
    }

    // Cloud has no goals yet, or local goals are strictly newer -> push local.
    const payloadToPush: KeystrokeLogGoalsPayload = {
      ...local,
      updatedAt: local.updatedAt > 0 ? local.updatedAt : nowMs(),
    };
    await fetchFn(`${backendUrl}/keystroke-logs/goals`, {
      method: "PUT",
      headers: {
        ...headers,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(payloadToPush),
      credentials: "include",
    });
  }

  async function pushGoalsOnly(): Promise<void> {
    const uid = getUid();
    if (uid === null || disposed) return;
    const token = await resolveToken();
    if (token === null || getUid() !== uid) return;

    const local = goalsAdapter.getLocal();
    const payloadToPush: KeystrokeLogGoalsPayload = {
      ...local,
      updatedAt: local.updatedAt > 0 ? local.updatedAt : nowMs(),
    };
    try {
      await fetchFn(`${backendUrl}/keystroke-logs/goals`, {
        method: "PUT",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
          Accept: "application/json",
          "X-Client-Version": clientVersion,
        },
        body: JSON.stringify(payloadToPush),
        credentials: "include",
      });
    } catch {
      // Best-effort; next syncDown/syncNow reconciles goals via updatedAt.
    }
  }

  async function runSyncDown(): Promise<SyncDownResult> {
    const uid = getUid();
    if (uid === null || disposed) {
      return {
        fetchedBatches: 0,
        importedLogs: 0,
        skippedLogs: 0,
        cloudBatchCount: 0,
      };
    }

    const token = await resolveToken();
    if (token === null) {
      return {
        fetchedBatches: 0,
        importedLogs: 0,
        skippedLogs: 0,
        cloudBatchCount: status.cloudBatchCount,
      };
    }

    beginOp();
    let fetchedBatches = 0;
    let importedLogs = 0;
    let skippedLogs = 0;
    let cloudBatchCount = status.cloudBatchCount;
    let hadError = false;
    let errorMessage: string | null = null;

    try {
      const remoteBatches: KeystrokeLogBatchMeta[] = [];
      let cursor: string | undefined;

      do {
        if (getUid() !== uid || disposed) {
          return {
            fetchedBatches,
            importedLogs,
            skippedLogs,
            cloudBatchCount,
          };
        }
        const url = new URL(
          `${backendUrl}/keystroke-logs/batches`,
          "http://localhost",
        );
        if (cursor !== undefined) {
          url.searchParams.set("cursor", cursor);
        }
        const requestUrl =
          backendUrl.startsWith("http://") || backendUrl.startsWith("https://")
            ? url.toString()
            : `${url.pathname}${url.search}`;

        const res = await fetchFn(requestUrl, {
          method: "GET",
          headers: {
            Authorization: `Bearer ${token}`,
            Accept: "application/json",
            "X-Client-Version": clientVersion,
          },
          credentials: "include",
        });

        if (!res.ok) {
          const body: unknown = await res.json().catch(() => null);
          hadError = true;
          errorMessage = extractErrorMessage(
            body,
            `Failed to list cloud logs (HTTP ${res.status})`,
          );
          break;
        }

        const body = (await res.json()) as ListKeystrokeLogBatchesResponse;
        remoteBatches.push(...body.data.batches);
        cursor = body.data.cursor;
      } while (cursor !== undefined);

      if (!hadError && getUid() === uid && !disposed) {
        cloudBatchCount = remoteBatches.length;
        setStatus({ cloudBatchCount });

        const downloaded = new Set(await storage.getDownloadedBatchIds(uid));
        const missing = remoteBatches.filter((b) => !downloaded.has(b.batchId));

        for (const batch of missing) {
          if (getUid() !== uid || disposed) break;
          const res = await fetchFn(
            `${backendUrl}/keystroke-logs/batches/${encodeURIComponent(batch.month)}/${encodeURIComponent(batch.batchId)}`,
            {
              method: "GET",
              headers: {
                Authorization: `Bearer ${token}`,
                Accept: "application/json",
                "X-Client-Version": clientVersion,
              },
              credentials: "include",
            },
          );
          if (!res.ok) {
            const body: unknown = await res.json().catch(() => null);
            hadError = true;
            errorMessage = extractErrorMessage(
              body,
              `Failed to download batch ${batch.batchId} (HTTP ${res.status})`,
            );
            break;
          }

          const rawPayload: unknown = await res.json().catch(() => null);
          if (!isCloudBatchPayload(rawPayload)) {
            continue;
          }

          const imported = await storage.importCloudBatchLogs(
            rawPayload.logs,
            batch.batchId,
            rawPayload.uploadedAt,
          );
          await storage.addDownloadedBatchIds(uid, [batch.batchId]);
          fetchedBatches += 1;
          importedLogs += imported.importedCount;
          skippedLogs += imported.skippedCount;
        }

        if (!hadError && getUid() === uid && !disposed) {
          await syncGoals(uid, token);
          setStatus({ lastSyncedAt: nowMs() });
        }
      }
    } catch (err) {
      hadError = true;
      errorMessage =
        err instanceof Error ? err.message : "Network error while syncing";
    } finally {
      await refreshCounts();
      endOp(hadError, errorMessage);
    }

    return {
      fetchedBatches,
      importedLogs,
      skippedLogs,
      cloudBatchCount,
    };
  }

  async function syncDown(): Promise<SyncDownResult> {
    if (getUid() === null || disposed) {
      return {
        fetchedBatches: 0,
        importedLogs: 0,
        skippedLogs: 0,
        cloudBatchCount: 0,
      };
    }
    if (syncDownInFlight !== null) {
      return syncDownInFlight;
    }
    const run = runSyncDown().finally(() => {
      if (syncDownInFlight === run) {
        syncDownInFlight = null;
      }
    });
    syncDownInFlight = run;
    return run;
  }

  async function syncNow(): Promise<{
    flush: FlushResult;
    pull: SyncDownResult;
  }> {
    if (retryTimer !== null) {
      clearTimeout(retryTimer);
      retryTimer = null;
    }
    retryAttempts = 0;
    const flush = await flushPending();
    const pull = await syncDown();
    return { flush, pull };
  }

  async function notifyLogSaved(): Promise<void> {
    const current = await refreshCounts();
    if (current.uid === null || disposed) return;

    if (current.pendingCount >= autoFlushThreshold) {
      if (debounceTimer !== null) {
        clearTimeout(debounceTimer);
        debounceTimer = null;
      }
      void flushPending();
      return;
    }

    if (current.pendingCount > 0) {
      if (debounceTimer !== null) {
        clearTimeout(debounceTimer);
      }
      debounceTimer = setTimeout(() => {
        debounceTimer = null;
        if (!disposed && getUid() !== null) {
          void flushPending();
        }
      }, autoFlushDebounceMs);
    }
  }

  function notifyGoalsChanged(): void {
    if (getUid() === null || disposed) return;
    if (goalsTimer !== null) {
      clearTimeout(goalsTimer);
    }
    goalsTimer = setTimeout(() => {
      goalsTimer = null;
      void pushGoalsOnly();
    }, goalsPushDebounceMs);
  }

  async function approveLocalLogsUpload(): Promise<FlushResult> {
    if (getUid() === null || disposed) {
      return { uploadedBatches: 0, uploadedLogs: 0, failed: false };
    }
    await storage.transitionSyncState("awaiting-consent", "pending");
    await refreshCounts();
    return flushPending();
  }

  async function keepLocalLogsOnly(): Promise<number> {
    const updated = await storage.transitionSyncState(
      "awaiting-consent",
      "local-only",
    );
    await refreshCounts();
    return updated;
  }

  async function deleteCloudLogs(options?: {
    clearLocal?: boolean;
  }): Promise<DeleteCloudLogsResult> {
    const uid = getUid();
    if (uid === null) {
      throw new Error("Sign in to delete cloud logs");
    }

    clearTimers();
    retryAttempts = 0;

    const token = await resolveToken();
    if (token === null) {
      throw new Error("Missing auth token");
    }

    beginOp();
    let hadError = false;
    let errorMessage: string | null = null;
    try {
      const response = await fetchFn(`${backendUrl}/keystroke-logs`, {
        method: "DELETE",
        headers: {
          Authorization: `Bearer ${token}`,
          Accept: "application/json",
          "X-Client-Version": clientVersion,
        },
        credentials: "include",
      });

      if (!response.ok) {
        const body: unknown = await response.json().catch(() => null);
        const msg = extractErrorMessage(
          body,
          `Failed to delete cloud logs (HTTP ${response.status})`,
        );
        hadError = true;
        errorMessage = msg;
        throw new Error(msg);
      }

      const body = (await response.json()) as DeleteKeystrokeLogsResponse;
      await storage.clearDownloadedBatchIds(uid);
      if (options?.clearLocal === true) {
        await storage.clearAll();
      } else {
        await storage.transitionSyncState(["synced", "pending"], "local-only", {
          clearBatchMeta: true,
        });
      }
      setStatus({ cloudBatchCount: 0, lastSyncedAt: null });
      return { deletedCount: body.data.deletedCount };
    } catch (err) {
      hadError = true;
      errorMessage =
        err instanceof Error ? err.message : "Failed to delete cloud logs";
      throw err;
    } finally {
      await refreshCounts();
      endOp(hadError, errorMessage);
    }
  }

  async function handleAuthChange(uid: string | null): Promise<void> {
    clearTimers();
    retryAttempts = 0;
    cachedToken = null;

    if (uid === null) {
      setStatus({
        phase: "signed-out",
        uid: null,
        cloudBatchCount: 0,
        lastSyncedAt: null,
        lastError: null,
      });
      await refreshCounts();
      return;
    }

    setStatus({
      phase: "idle",
      uid,
      lastError: null,
    });
    // Pre-warm cached token so visibilitychange/pagehide keepalive flushes have it ready.
    void resolveToken();
    const current = await refreshCounts();
    if (current.pendingCount > 0) {
      void flushPending();
    }
    void syncDown();
  }

  function dispose(): void {
    disposed = true;
    clearTimers();
  }

  return {
    getStatus: () => status,
    refreshCounts,
    handleAuthChange,
    notifyLogSaved,
    notifyGoalsChanged,
    flushPending,
    flushForPageHide,
    syncDown,
    syncNow,
    approveLocalLogsUpload,
    keepLocalLogsOnly,
    deleteCloudLogs,
    dispose,
  };
}

const [cloudSyncStatusSignal, setCloudSyncStatusSignal] =
  createSignal<CloudSyncStatus>(createInitialStatus(null));

export function getCloudSyncStatus(): CloudSyncStatus {
  return cloudSyncStatusSignal();
}

export const cloudSync: CloudSyncManager = createCloudSyncManager({
  storage: analysisStorage,
  getUid: getUserId,
  getIdToken: getAuthToken,
  backendUrl: envConfig.backendUrl,
  clientVersion: envConfig.clientVersion,
  onStatusChange: (next) => setCloudSyncStatusSignal(next),
});

let cloudSyncInitialized = false;

/**
 * Installs app-wide cloud sync hooks once at boot:
 * - Reacts to auth sign-in/sign-out (zero network calls while signed out)
 * - Flushes pending logs on capture threshold / debounce / pagehide / visibilitychange
 * - Debounces synced goal updates
 */
export function initCloudSync(): void {
  if (cloudSyncInitialized) return;
  cloudSyncInitialized = true;

  keystrokeCapture.setOnLogSaved(() => {
    void cloudSync.notifyLogSaved();
  });

  subscribeGoalsChanged(() => {
    cloudSync.notifyGoalsChanged();
  });

  createRoot(() => {
    createEffectOn(getUserId, (uid) => {
      void cloudSync.handleAuthChange(uid);
    });
  });

  if (typeof document !== "undefined") {
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "hidden") {
        void cloudSync.flushForPageHide();
      }
    });
  }

  if (typeof window !== "undefined") {
    window.addEventListener("pagehide", () => {
      void cloudSync.flushForPageHide();
    });
  }
}
