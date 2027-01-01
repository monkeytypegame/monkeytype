import { Notifications } from "@frontend/components/layout/overlays/Notifications";
import { QueryClientProvider } from "@tanstack/solid-query";
import { RouterProvider } from "@tanstack/solid-router";
import { render } from "solid-js/web";

import { Dialog } from "./components/Dialog";
import { queryClient } from "./lib/query";
import { router } from "./router";

render(
  () => (
    <QueryClientProvider client={queryClient}>
      {/* first, because it has no top position */}
      <Notifications />
      <RouterProvider router={router} />
      <Dialog />
    </QueryClientProvider>
  ),
  document.querySelector("#root") as HTMLElement,
);
