import { Accessor, JSXElement } from "solid-js";

import { isFocusMode } from "../../../states/test";
import { cn } from "../../../utils/cn";

/**
 * Every tribe header's shell, the sign of racing online: a large title, a
 * line of info below, something on the right. With `mutesInFocus`, it mutes
 * while typing in focus mode: the title in sub, the subtitle faded; `right`
 * gets that state to mute itself (the room timer).
 */
export function TribeHeader(props: {
  title: JSXElement;
  subtitle?: JSXElement;
  right?: (muted: Accessor<boolean>) => JSXElement;
  mutesInFocus?: boolean;
  class?: string;
  "data-ui-element"?: string;
}): JSXElement {
  const muted = (): boolean => props.mutesInFocus === true && isFocusMode();
  return (
    <div
      class={cn(
        "grid grid-cols-[1fr_auto] items-center gap-8 max-sm:gap-4",
        props.class,
      )}
      data-ui-element={props["data-ui-element"]}
    >
      <div class="grid gap-1">
        <div
          class={cn(
            "text-3xl transition-colors duration-125",
            muted() ? "text-sub" : "text-text",
          )}
        >
          {props.title}
        </div>
        <div
          class={cn(
            "text-sub transition-opacity duration-125",
            muted() && "opacity-25",
          )}
        >
          {props.subtitle}
        </div>
      </div>
      {props.right?.(muted)}
    </div>
  );
}
