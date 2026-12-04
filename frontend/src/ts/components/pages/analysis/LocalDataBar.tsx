import { createSignal, JSXElement, Show } from "solid-js";

import { getGoals } from "../../../analysis/goals";
import {
  analysisStorage,
  exportAndDownloadLogs,
  formatBytes,
  type StorageSummary,
} from "../../../analysis/storage";
import {
  showErrorNotification,
  showNoticeNotification,
  showSuccessNotification,
} from "../../../states/notifications";
import { Button } from "../../common/Button";
import { Fa } from "../../common/Fa";

type LocalDataBarProps = {
  summary: StorageSummary;
  onDataChanged: () => void;
};

export function LocalDataBar(props: LocalDataBarProps): JSXElement {
  const [busyAction, setBusyAction] = createSignal<
    "export" | "rebuild" | "clear" | null
  >(null);
  const [confirmingClear, setConfirmingClear] = createSignal(false);

  const handleExport = async (): Promise<void> => {
    setBusyAction("export");
    try {
      const artifact = await exportAndDownloadLogs(getGoals(), analysisStorage);
      showSuccessNotification(
        `Exported ${props.summary.totalLogs} logs (${artifact.filename}, ${formatBytes(artifact.byteSize)})`,
      );
    } catch (e) {
      showErrorNotification("Failed to export local logs", { error: e });
    } finally {
      setBusyAction(null);
    }
  };

  const handleRebuild = async (): Promise<void> => {
    setBusyAction("rebuild");
    try {
      const res = await analysisStorage.rebuildAllStats();
      props.onDataChanged();
      showSuccessNotification(`Rebuilt stats from ${res.logCount} raw logs`);
    } catch (e) {
      showErrorNotification("Failed to rebuild stats", { error: e });
    } finally {
      setBusyAction(null);
    }
  };

  const handleClear = async (): Promise<void> => {
    setBusyAction("clear");
    try {
      await analysisStorage.clearAll();
      setConfirmingClear(false);
      props.onDataChanged();
      showNoticeNotification("Cleared all local keystroke logs");
    } catch (e) {
      showErrorNotification("Failed to clear local logs", { error: e });
    } finally {
      setBusyAction(null);
    }
  };

  return (
    <section class="flex flex-wrap items-center justify-between gap-3 rounded bg-sub-alt p-4 text-xs">
      <div class="flex flex-wrap items-center gap-x-4 gap-y-1 text-sub">
        <span class="inline-flex items-center gap-1.5 font-medium text-text">
          <Fa icon="fa-file-code" fixedWidth />
          <span>Local IndexedDB Data</span>
        </span>
        <span>
          <span class="font-mono text-text">{props.summary.totalLogs}</span>{" "}
          logs ({props.summary.completedLogs} completed,{" "}
          {props.summary.abortedLogs} aborted)
        </span>
        <span>
          Approx size:{" "}
          <span class="font-mono text-text">
            {formatBytes(props.summary.totalBytes)}
          </span>
        </span>
      </div>

      <div class="flex flex-wrap items-center gap-2">
        <Button
          variant="button"
          class="bg-bg px-3 py-1.5 text-xs"
          disabled={busyAction() !== null || props.summary.totalLogs === 0}
          fa={{ icon: "fa-download", fixedWidth: true }}
          text={
            busyAction() === "export"
              ? "Exporting..."
              : "Export logs (.json.gz)"
          }
          onClick={() => void handleExport()}
        />

        <Button
          variant="button"
          class="bg-bg px-3 py-1.5 text-xs"
          disabled={busyAction() !== null}
          fa={{
            icon: "fa-redo-alt",
            fixedWidth: true,
            spin: busyAction() === "rebuild",
          }}
          text={busyAction() === "rebuild" ? "Rebuilding..." : "Rebuild stats"}
          onClick={() => void handleRebuild()}
        />

        <Show
          when={confirmingClear()}
          fallback={
            <Button
              variant="button"
              class="bg-bg px-3 py-1.5 text-xs"
              disabled={busyAction() !== null || props.summary.totalLogs === 0}
              fa={{ icon: "fa-trash", fixedWidth: true }}
              text="Clear local logs"
              onClick={() => setConfirmingClear(true)}
            />
          }
        >
          <div class="flex items-center gap-1.5 rounded bg-bg px-2 py-1">
            <span class="text-error">
              Delete all {props.summary.totalLogs} logs?
            </span>
            <Button
              variant="button"
              danger={true}
              class="px-2.5 py-1 text-xs"
              disabled={busyAction() !== null}
              text={busyAction() === "clear" ? "Clearing..." : "Confirm"}
              onClick={() => void handleClear()}
            />
            <Button
              variant="text"
              class="px-2 py-1 text-xs"
              disabled={busyAction() !== null}
              text="Cancel"
              onClick={() => setConfirmingClear(false)}
            />
          </div>
        </Show>
      </div>
    </section>
  );
}
