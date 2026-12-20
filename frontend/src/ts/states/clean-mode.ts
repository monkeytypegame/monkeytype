import { z } from "zod";

import { createLocalStorageSignal } from "../hooks/createLocalStorageSignal";
import { getVisiblePage } from "./router";

export const [isCleanModeEnabled, setCleanModeEnabled] =
  createLocalStorageSignal({
    key: "cleanTestView",
    schema: z.boolean(),
    fallback: false,
  });

export function isCleanTest(): boolean {
  return isCleanModeEnabled() && getVisiblePage() === "test";
}

export function toggleCleanMode(): void {
  setCleanModeEnabled((enabled) => !enabled);
}
