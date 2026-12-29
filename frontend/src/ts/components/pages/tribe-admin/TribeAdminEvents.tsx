import { createMemo, For, JSXElement } from "solid-js";

import { AdminRoomDebug } from "../../../tribe/tribe-admin";
import { formatEventTime } from "../../../tribe/tribe-admin-debug";

/** What happened in a room lately, newest first. */
export function TribeAdminEvents(props: {
  events: AdminRoomDebug["events"];
}): JSXElement {
  const newestFirst = createMemo(() => props.events.toReversed(), undefined, {
    // a refresh without a new event keeps the rows
    equals: (a, b) => JSON.stringify(a) === JSON.stringify(b),
  });

  return (
    <div
      class="grid max-h-64 grid-cols-[auto_1fr] gap-x-6 gap-y-1 overflow-y-auto text-xs"
      data-ui-element="tribeAdminEvents"
    >
      <For each={newestFirst()}>
        {(event) => (
          <>
            <div class="text-sub">{formatEventTime(event.at)}</div>
            <div class="wrap-anywhere text-text">{event.text}</div>
          </>
        )}
      </For>
    </div>
  );
}
