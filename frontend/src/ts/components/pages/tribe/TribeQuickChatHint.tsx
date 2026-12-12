import { For, JSXElement, Show } from "solid-js";

import { getQuickChatSet, QUICK_CHATS } from "../../../tribe/quick-chat";
import { cn } from "../../../utils/cn";
import { Kbd } from "../../common/Kbd";

/** The keys of the quick chats this player can send now. */
export function TribeQuickChatHint(props: { class?: string }): JSXElement {
  return (
    <Show when={getQuickChatSet()}>
      {(set) => (
        <div
          class={cn(
            "flex flex-wrap justify-center gap-x-4 text-xs text-sub",
            props.class,
          )}
        >
          <For each={QUICK_CHATS[set()]}>
            {(text, i) => (
              <span>
                <Kbd text={`${i() + 1}`} /> {text}
                {/* <span class="text-main">{i() + 1}</span> {text} */}
              </span>
            )}
          </For>
        </div>
      )}
    </Show>
  );
}
