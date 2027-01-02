import { JSXElement, Show } from "solid-js";

import { Button } from "./Button";

/** Off and on next to each other, like in the site's settings. */
export function Toggle(props: {
  label: string;
  hint?: string;
  value: boolean;
  disabled?: boolean;
  big?: boolean;
  /** Also if it already has the value, which can be outdated. */
  onChange: (value: boolean) => void;
}): JSXElement {
  const size = () =>
    props.big ? "min-w-20 py-5 text-lg sm:min-w-32" : "min-w-16 py-3 sm:py-2";

  return (
    <div class="flex items-center justify-between gap-4">
      <span class="min-w-0">
        {props.label}
        <Show when={props.hint}>
          <span class="block text-xs text-sub">{props.hint}</span>
        </Show>
      </span>
      <div
        class="grid shrink-0 grid-cols-2 gap-2"
        role="group"
        aria-label={props.label}
      >
        <Button
          class={size()}
          text="off"
          active={!props.value}
          disabled={props.disabled}
          dataset={{ "aria-pressed": `${!props.value}` }}
          onClick={() => props.onChange(false)}
        />
        <Button
          class={size()}
          text="on"
          active={props.value}
          disabled={props.disabled}
          dataset={{ "aria-pressed": `${props.value}` }}
          onClick={() => props.onChange(true)}
        />
      </div>
    </div>
  );
}
