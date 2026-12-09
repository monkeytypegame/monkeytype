import { z } from "zod";

import { createLocalStorageSignal } from "../hooks/createLocalStorageSignal";

// not part of the config schema on purpose - this is a local only preference
export const [
  getDisableTribeClientsidePrediction,
  setDisableTribeClientsidePrediction,
  resetDisableTribeClientsidePrediction,
] = createLocalStorageSignal({
  key: "disableTribeClientsidePrediction",
  schema: z.boolean(),
  fallback: false,
});
