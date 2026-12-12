import { JSXElement } from "solid-js";

import {
  getSimulatedPing,
  setSimulatedPing,
} from "../../tribe/tribe-socket/simulated-ping";

/** This tab's simulated tribe ping (ms) and jitter, applied on change. */
export function TribePingControl(): JSXElement {
  const field = (
    label: string,
    value: () => number,
    set: (value: number) => void,
  ): JSXElement => (
    <label class="flex items-center gap-1">
      {label}
      <input
        type="number"
        min="0"
        step="10"
        class="w-16 rounded-half bg-sub-alt px-1 text-text"
        value={value()}
        onChange={(e) => set(Math.max(0, Number(e.currentTarget.value) || 0))}
      />
    </label>
  );

  return (
    <div class="flex items-center gap-2">
      {field(
        "ping",
        () => getSimulatedPing().ms,
        (ms) => setSimulatedPing(ms, getSimulatedPing().jitter),
      )}
      {field(
        "±",
        () => getSimulatedPing().jitter,
        (jitter) => setSimulatedPing(getSimulatedPing().ms, jitter),
      )}
    </div>
  );
}
