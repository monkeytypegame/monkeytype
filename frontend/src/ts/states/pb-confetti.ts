import { z } from "zod";

import { createLocalStorageSignal } from "../hooks/createLocalStorageSignal";

// not part of the config schema on purpose - this is a local only preference
export const [getPbConfetti, setPbConfetti, resetPbConfetti] =
  createLocalStorageSignal({
    key: "pbConfetti",
    schema: z.boolean(),
    fallback: true,
  });
