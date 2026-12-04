import { JSXElement, Show } from "solid-js";

import { getCloudSyncStatus } from "../../../analysis/sync";
import { isAuthenticated } from "../../../auth/state";
import { getRoutePage } from "../../../states/router";
import { isTestActive, isTestRestarting } from "../../../test/engine/state";
import { CloudSyncConsentBanner } from "../../pages/analysis/CloudSyncConsentBanner";

/**
 * Unobtrusive floating consent notice outside `/analysis`.
 * Hidden during active typing or restarts and fixed-positioned so it never causes layout shift.
 */
export function CloudSyncConsentOverlay(): JSXElement {
  const shouldShow = (): boolean =>
    isAuthenticated() &&
    getCloudSyncStatus().awaitingConsentCount > 0 &&
    getRoutePage() !== "analysis" &&
    !isTestActive() &&
    !isTestRestarting();

  return (
    <Show when={shouldShow()}>
      <div class="fixed right-4 bottom-4 z-50 max-w-md">
        <CloudSyncConsentBanner compact={true} />
      </div>
    </Show>
  );
}
