import { JSXElement, lazy, onMount, Suspense } from "solid-js";

import { getClientState, getRoomState } from "../../states/tribe";
import { TribePingControl } from "./TribePingControl";

let DevComponents: (() => JSXElement) | undefined;

if (import.meta.env.DEV) {
  const LazyTanstackDevtools = lazy(async () =>
    import("./TanstackDevtools").then((m) => ({
      default: m.TanStackDevtools,
    })),
  );
  const LazyDevOptionsModal = lazy(async () =>
    import("../modals/DevOptionsModal").then((m) => ({
      default: m.DevOptionsModal,
    })),
  );

  const LazySolidDevtoolsOverlay = lazy(async () =>
    import("@solid-devtools/overlay").then((m) => ({
      default: () => {
        onMount(() => {
          m.attachDevtoolsOverlay({
            defaultOpen: false,
            noPadding: true,
          });
        });

        return null;
      },
    })),
  );

  DevComponents = () => (
    <>
      <div class="fixed top-8 left-8 -z-1 text-[3rem] text-sub opacity-25">
        local
      </div>
      <div class="fixed right-8 bottom-8 -z-1 text-[3rem] text-sub opacity-25">
        local
      </div>
      {/* tribe client and room state, this tab's simulated tribe ping */}
      <div class="fixed bottom-0 left-0 z-1000 flex items-center gap-4 rounded-tr bg-bg px-2 py-1 text-sm text-sub">
        <div>
          {getClientState()} - {getRoomState()}
        </div>
        <TribePingControl />
      </div>
      <Suspense>
        <LazyTanstackDevtools />
        <LazyDevOptionsModal />
        <LazySolidDevtoolsOverlay />
      </Suspense>
    </>
  );
}

export function DevTools(): JSXElement {
  return DevComponents?.() ?? null;
}
