import { For, JSXElement, onMount } from "solid-js";

import {
  getUserQuickChats,
  quickChatDurationMs,
} from "../../../tribe/quick-chat";

/**
 * The player's quick chats, floating up from above their name. Goes inside a
 * positioned element holding the name.
 */
export function TribeQuickChats(props: { userId: string }): JSXElement {
  return (
    <div class="pointer-events-none absolute bottom-full left-0">
      <For each={getUserQuickChats(props.userId)}>
        {(chat) => <FloatingQuickChat text={chat.text} />}
      </For>
    </div>
  );
}

function FloatingQuickChat(props: { text: string }): JSXElement {
  let el: HTMLDivElement | undefined;
  onMount(() => {
    el?.animate(
      [
        { transform: "translateY(0)", opacity: 1 },
        { transform: "translateY(-1em)", opacity: 0 },
      ],
      { duration: quickChatDurationMs, easing: "ease-out", fill: "forwards" },
    );
  });
  return (
    <div
      ref={(e) => (el = e)}
      class="absolute bottom-0 left-0 whitespace-nowrap text-text"
    >
      {props.text}
    </div>
  );
}
