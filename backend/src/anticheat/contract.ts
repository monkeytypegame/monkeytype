import type { AnticheatModule } from "@monkeytype/schemas/anticheat";
import type * as Anticheat from "./index";

type Satisfies<T extends U, U> = T;

/**
 * Compile error if `index.ts` (the stub, or the private module copied over it
 * at deploy) drifts from the contract.
 */
export type AnticheatContractCheck = Satisfies<
  typeof Anticheat,
  AnticheatModule
>;
