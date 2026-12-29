import { JSXElement } from "solid-js";

import { cn } from "../../utils/cn";

/** A tribe room's color: its code is hex, so it doubles as one. */
export function RoomColor(props: {
  roomId: string;
  class?: string;
}): JSXElement {
  return (
    <div
      class={cn("size-4 shrink-0 rounded-full border-2 border-bg", props.class)}
      style={{ "background-color": `#${props.roomId}` }}
    ></div>
  );
}
