import { createSignal, JSXElement, Show } from "solid-js";

import { cloudSync, getCloudSyncStatus } from "../../../analysis/sync";
import { isAuthenticated } from "../../../auth/state";
import {
  showErrorNotification,
  showNoticeNotification,
  showSuccessNotification,
} from "../../../states/notifications";
import { cn } from "../../../utils/cn";
import { Button } from "../../common/Button";
import { Fa } from "../../common/Fa";

type CloudSyncConsentBannerProps = {
  compact?: boolean;
  onResolved?: () => void;
};

/** One-time consent banner shown when signed in with pre-sign-in local keystroke logs. */
export function CloudSyncConsentBanner(
  props: CloudSyncConsentBannerProps,
): JSXElement {
  const [busy, setBusy] = createSignal<"upload" | "keep-local" | null>(null);
  const count = (): number => getCloudSyncStatus().awaitingConsentCount;
  const shouldShow = (): boolean => isAuthenticated() && count() > 0;

  const handleUpload = async (): Promise<void> => {
    setBusy("upload");
    try {
      const res = await cloudSync.approveLocalLogsUpload();
      props.onResolved?.();
      if (res.failed) {
        showErrorNotification(
          "Could not finish uploading local logs. They remain queued and will retry automatically.",
        );
      } else {
        showSuccessNotification(
          `Uploaded ${res.uploadedLogs} local keystroke ${res.uploadedLogs === 1 ? "log" : "logs"} to cloud storage`,
        );
      }
    } catch (e) {
      showErrorNotification("Failed to upload local logs", { error: e });
    } finally {
      setBusy(null);
    }
  };

  const handleKeepLocal = async (): Promise<void> => {
    setBusy("keep-local");
    try {
      const marked = await cloudSync.keepLocalLogsOnly();
      props.onResolved?.();
      showNoticeNotification(
        `Kept ${marked} pre-existing ${marked === 1 ? "log" : "logs"} local-only on this device`,
      );
    } catch (e) {
      showErrorNotification("Failed to update local log preferences", {
        error: e,
      });
    } finally {
      setBusy(null);
    }
  };

  return (
    <Show when={shouldShow()}>
      <div
        class={cn(
          "flex flex-wrap items-center justify-between gap-3 rounded border border-main/40 bg-sub-alt text-xs",
          props.compact === true ? "p-3 shadow-lg" : "p-4",
        )}
      >
        <div class="flex min-w-0 flex-1 items-start gap-2.5">
          <Fa icon="fa-cloud-upload-alt" class="mt-0.5 shrink-0 text-main" />
          <div class="flex flex-col gap-0.5">
            <span class="font-medium text-text">
              {count()} local keystroke {count() === 1 ? "log" : "logs"}{" "}
              recorded before sign-in
            </span>
            <span class="text-sub">
              Upload these pre-existing local logs to your account for cloud
              backup and multi-device sync, or keep them local-only on this
              device. New tests recorded while signed in sync automatically.
            </span>
          </div>
        </div>

        <div class="flex flex-wrap items-center gap-2">
          <Button
            variant="button"
            class="bg-main px-3 py-1.5 text-xs text-bg"
            disabled={busy() !== null}
            fa={{
              icon: busy() === "upload" ? "fa-sync-alt" : "fa-cloud-upload-alt",
              fixedWidth: true,
              spin: busy() === "upload",
            }}
            text={busy() === "upload" ? "Uploading..." : "Upload local logs"}
            onClick={() => void handleUpload()}
          />
          <Button
            variant="button"
            class="bg-bg px-3 py-1.5 text-xs"
            disabled={busy() !== null}
            text={busy() === "keep-local" ? "Saving..." : "Keep local only"}
            onClick={() => void handleKeepLocal()}
          />
        </div>
      </div>
    </Show>
  );
}
