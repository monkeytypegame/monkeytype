import { JSXElement, Show } from "solid-js";

import { getConfig } from "../../../../config/store";
import {
  getTribeDelta,
  isTribeDeltaTextVisible,
} from "../../../../tribe/tribe-delta";
import { cn } from "../../../../utils/cn";

export function TribeDeltaText(): JSXElement {
  const value = (): number | undefined => getTribeDelta()?.value;

  const text = (): string => {
    const v = value();
    if (v === undefined) return "-";
    if (v > 0) return `+${Math.floor(v)}`;
    return `${Math.floor(v)}`;
  };

  return (
    <Show when={isTribeDeltaTextVisible()}>
      <div
        class={cn(
          "pointer-events-none absolute top-0 right-0 leading-[1em] text-sub",
          (value() ?? 0) > 0 && "text-main",
          (value() ?? 0) < 0 && "text-error",
        )}
        style={{
          "font-size": `${getConfig.fontSize}rem`,
          opacity: getConfig.timerOpacity,
        }}
      >
        {text()}
      </div>
    </Show>
  );
}
