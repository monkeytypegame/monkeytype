import { JSXElement, lazy, onMount, Suspense } from "solid-js";

import { getClientState, getRoomState } from "../../states/tribe";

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
      {/* tribe client and room state */}
      <div class="fixed z-1000">
        {getClientState()} - {getRoomState()}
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
