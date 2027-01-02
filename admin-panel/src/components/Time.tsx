import { JSXElement } from "solid-js";

import { formatAge, formatTime } from "../lib/format";

export function Time(props: { value: number; age?: boolean }): JSXElement {
  return (
    <span
      class="whitespace-nowrap"
      title={`${formatTime(props.value)}, ${formatAge(props.value)}`}
    >
      {props.age ? formatAge(props.value) : formatTime(props.value)}
    </span>
  );
}
