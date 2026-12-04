import { createSignal, JSXElement, Show } from "solid-js";

import { cloudSync, getCloudSyncStatus } from "../../../analysis/sync";
import { isAuthenticated } from "../../../auth/state";
import {
  showErrorNotification,
  showNoticeNotification,
  showSuccessNotification,
} from "../../../states/notifications";
import { Button } from "../../common/Button";
import { Fa } from "../../common/Fa";

type CloudSyncBarProps = {
  onDataChanged: () => void;
};

function formatLastSynced(epochMs: number | null): string {
  if (epochMs === null) return "";
  return new Date(epochMs).toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function CloudSyncBar(props: CloudSyncBarProps): JSXElement {
  const [busyAction, setBusyAction] = createSignal<"sync" | "delete" | null>(
    null,
  );
  const [confirmingDelete, setConfirmingDelete] = createSignal(false);
  const [alsoClearLocal, setAlsoClearLocal] = createSignal(false);

  const status = (): ReturnType<typeof getCloudSyncStatus> =>
    getCloudSyncStatus();

  const statusLabel = (): string => {
    if (!isAuthenticated()) return "Signed out (local only)";
    const s = status();
    if (s.phase === "syncing" || busyAction() === "sync") return "Syncing...";
    if (s.phase === "error") return "Sync error";
    if (s.pendingCount > 0) return `${s.pendingCount} pending`;
    return "Synced";
  };

  const handleSyncNow = async (): Promise<void> => {
    setBusyAction("sync");
    try {
      const { flush, pull } = await cloudSync.syncNow();
      props.onDataChanged();
      if (flush.failed) {
        showErrorNotification(
          status().lastError ?? "Some logs could not be uploaded",
        );
      } else {
        const parts: string[] = [];
        if (flush.uploadedLogs > 0) {
          parts.push(`uploaded ${flush.uploadedLogs}`);
        }
        if (pull.importedLogs > 0) {
          parts.push(`imported ${pull.importedLogs}`);
        }
        showSuccessNotification(
          parts.length > 0
            ? `Cloud sync complete (${parts.join(", ")})`
            : "Cloud logs are up to date",
        );
      }
    } catch (e) {
      showErrorNotification("Failed to sync cloud logs", { error: e });
    } finally {
      setBusyAction(null);
    }
  };

  const handleDeleteCloud = async (): Promise<void> => {
    setBusyAction("delete");
    try {
      const clearLocal = alsoClearLocal();
      const { deletedCount } = await cloudSync.deleteCloudLogs({ clearLocal });
      setConfirmingDelete(false);
      setAlsoClearLocal(false);
      props.onDataChanged();
      showNoticeNotification(
        clearLocal
          ? `Deleted ${deletedCount} cloud objects and cleared all local keystroke logs`
          : `Deleted ${deletedCount} cloud objects. Local copies on this device are now local-only.`,
      );
    } catch (e) {
      showErrorNotification("Failed to delete cloud logs", { error: e });
    } finally {
      setBusyAction(null);
    }
  };

  return (
    <section class="flex flex-wrap items-center justify-between gap-3 rounded bg-sub-alt p-4 text-xs">
      <div class="flex flex-wrap items-center gap-x-4 gap-y-1 text-sub">
        <span class="inline-flex items-center gap-1.5 font-medium text-text">
          <Fa icon="fa-cloud" fixedWidth />
          <span>Cloud Sync</span>
        </span>

        <span class="inline-flex items-center gap-1.5">
          <Show
            when={status().phase === "error"}
            fallback={
              <Fa
                icon={
                  status().phase === "syncing" || busyAction() === "sync"
                    ? "fa-sync-alt"
                    : isAuthenticated()
                      ? "fa-check-circle"
                      : "fa-cloud"
                }
                spin={status().phase === "syncing" || busyAction() === "sync"}
                class={isAuthenticated() ? "text-main" : "text-sub"}
              />
            }
          >
            <Fa icon="fa-exclamation-triangle" class="text-error" />
          </Show>
          <span class={status().phase === "error" ? "text-error" : "text-text"}>
            {statusLabel()}
          </span>
        </span>

        <Show
          when={isAuthenticated()}
          fallback={
            <span>
              Sign in to back up keystroke logs and sync across devices.
            </span>
          }
        >
          <span>
            <span class="font-mono text-text">{status().cloudBatchCount}</span>{" "}
            cloud {status().cloudBatchCount === 1 ? "batch" : "batches"}
          </span>
          <span>
            <span class="font-mono text-text">{status().syncedCount}</span>{" "}
            synced
            <Show when={status().pendingCount > 0}>
              {", "}
              <span class="font-mono text-text">
                {status().pendingCount}
              </span>{" "}
              pending
            </Show>
            <Show when={status().localOnlyCount > 0}>
              {", "}
              <span class="font-mono text-text">
                {status().localOnlyCount}
              </span>{" "}
              local-only
            </Show>
          </span>
          <Show when={status().lastSyncedAt !== null}>
            <span>Last sync {formatLastSynced(status().lastSyncedAt)}</span>
          </Show>
          <Show
            when={status().phase === "error" && status().lastError !== null}
          >
            <span class="text-error">{status().lastError}</span>
          </Show>
        </Show>
      </div>

      <Show when={isAuthenticated()}>
        <div class="flex flex-wrap items-center gap-2">
          <Button
            variant="button"
            class="bg-bg px-3 py-1.5 text-xs"
            disabled={busyAction() !== null || status().phase === "syncing"}
            fa={{
              icon: "fa-sync-alt",
              fixedWidth: true,
              spin: busyAction() === "sync" || status().phase === "syncing",
            }}
            text={busyAction() === "sync" ? "Syncing..." : "Sync now"}
            onClick={() => void handleSyncNow()}
          />

          <Show
            when={confirmingDelete()}
            fallback={
              <Button
                variant="button"
                class="bg-bg px-3 py-1.5 text-xs"
                disabled={busyAction() !== null}
                fa={{ icon: "fa-trash", fixedWidth: true }}
                text="Delete cloud logs"
                onClick={() => setConfirmingDelete(true)}
              />
            }
          >
            <div class="flex flex-wrap items-center gap-2 rounded bg-bg px-3 py-1.5">
              <span class="text-error">
                Delete all cloud logs &amp; synced goals?
              </span>
              <label class="inline-flex cursor-pointer items-center gap-1 text-sub">
                <input
                  type="checkbox"
                  checked={alsoClearLocal()}
                  onChange={(e) => setAlsoClearLocal(e.currentTarget.checked)}
                />
                <span>Also clear local copies</span>
              </label>
              <Button
                variant="button"
                danger={true}
                class="px-2.5 py-1 text-xs"
                disabled={busyAction() !== null}
                text={busyAction() === "delete" ? "Deleting..." : "Confirm"}
                onClick={() => void handleDeleteCloud()}
              />
              <Button
                variant="text"
                class="px-2 py-1 text-xs"
                disabled={busyAction() !== null}
                text="Cancel"
                onClick={() => {
                  setConfirmingDelete(false);
                  setAlsoClearLocal(false);
                }}
              />
            </div>
          </Show>
        </div>
      </Show>
    </section>
  );
}
