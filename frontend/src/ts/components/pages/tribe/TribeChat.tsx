import {
  createEffect,
  For,
  JSXElement,
  on,
  onCleanup,
  onMount,
  Show,
} from "solid-js";

import { InputSuggestions } from "../../../elements/input-suggestions";
import {
  getChatInput,
  getChatMessages,
  getChattingUserNames,
  getSocketId,
  isWatchingRoom,
  setChatInput,
} from "../../../states/tribe";
import {
  emojiSuggestionData,
  isAnyChatSuggestionVisible,
  registerChatSuggestions,
  sendMessage,
  setChatting,
  userSuggestionData,
} from "../../../tribe/tribe-chat";
import { cn } from "../../../utils/cn";
import { ElementWithUtils } from "../../../utils/dom";

const scrollStickThresholdPx = 20;

/**
 * Room chat - used in the lobby and on the result screen.
 * Messages and the input value are shared between both.
 */
export function TribeChat(props: {
  // true while this chat is on screen - enables the "/" hotkey and scrolls to the bottom when shown
  isActive: boolean;
  class?: string;
}): JSXElement {
  let messagesEl: HTMLDivElement | undefined;
  let inputEl: HTMLInputElement | undefined;
  let stickToBottom = true;

  const scrollToBottom = (): void => {
    if (messagesEl === undefined) return;
    messagesEl.scrollTop = messagesEl.scrollHeight;
  };

  // keyed on the newest message, not the count: the count stops changing
  // once the chat holds its maximum
  createEffect(
    on(
      () => getChatMessages().at(-1)?.id,
      () => {
        if (stickToBottom) scrollToBottom();
      },
    ),
  );

  createEffect(
    on(
      () => props.isActive,
      (isActive) => {
        if (!isActive) return;
        stickToBottom = true;
        scrollToBottom();
      },
    ),
  );

  onMount(() => {
    if (inputEl === undefined) return;
    const input = new ElementWithUtils(inputEl);
    const users = new InputSuggestions(input, "@", "", 3, 0, "top", [
      "Enter",
      "Tab",
    ]);
    const emojis = new InputSuggestions(input, ":", ":", 3, 1, "top", [
      "Enter",
      "Tab",
    ]);
    users.applyEventListeners();
    emojis.applyEventListeners();
    const unregisterUsers = registerChatSuggestions(users);
    const unregisterEmojis = registerChatSuggestions(emojis);
    createEffect(() => users.setData(userSuggestionData()));
    createEffect(() => emojis.setData(emojiSuggestionData()));

    const focusHotkey = (e: KeyboardEvent): void => {
      if (!props.isActive || e.key !== "/") return;
      const target = e.target as HTMLElement | null;
      if (target?.closest("input, textarea, [contenteditable]")) return;
      e.preventDefault();
      inputEl?.focus();
    };
    document.addEventListener("keydown", focusHotkey);

    // a scroll while hidden (display: none) does nothing: catch up once the
    // log shows again, or whenever its size changes
    const resizeObserver = new ResizeObserver(() => {
      if (stickToBottom) scrollToBottom();
    });
    if (messagesEl !== undefined) resizeObserver.observe(messagesEl);

    onCleanup(() => {
      resizeObserver.disconnect();
      // a focused input that's removed fires no blur
      if (document.activeElement === inputEl) setChatting(false);
      unregisterUsers();
      unregisterEmojis();
      document.removeEventListener("keydown", focusHotkey);
    });
  });

  return (
    <div
      class={cn(
        "grid min-h-0 grid-rows-[auto_minmax(0,1fr)_auto_auto] gap-1",
        props.class,
      )}
    >
      <div class="text-sub">chat</div>
      <div
        ref={(el) => (messagesEl = el)}
        class="overflow-y-scroll"
        // a screen reader reads new messages out, once it's done talking
        role="log"
        aria-live="polite"
        aria-label="Chat"
        onScroll={(e) => {
          const el = e.currentTarget;
          stickToBottom =
            el.clientHeight + el.scrollTop >=
            el.scrollHeight - scrollStickThresholdPx;
        }}
      >
        <For each={getChatMessages()}>
          {(message, i) => {
            const isNewAuthor = (): boolean => {
              const previous = getChatMessages()[i() - 1];
              return !(
                previous !== undefined &&
                previous.isAdmin === message.isAdmin &&
                (previous.socketId === message.socketId ||
                  (previous.isSystem && message.isSystem))
              );
            };
            return (
              <div
                class={cn(
                  message.isSystem
                    ? "text-sub"
                    : "flex gap-2 break-words text-text",
                  isNewAuthor() && "mt-1",
                )}
              >
                <Show when={!message.isSystem}>
                  <div
                    class={cn(
                      "break-normal text-sub",
                      message.isAdmin === true && "text-error",
                      message.socketId !== undefined &&
                        message.socketId === getSocketId() &&
                        "text-main",
                    )}
                  >
                    {message.author}:
                  </div>
                </Show>
                <div
                  class="flex flex-wrap items-center gap-2 [&_.mention]:bg-text [&_.mention]:px-1 [&_.mention]:text-bg"
                  // escaped by the server
                  // oxlint-disable-next-line solid/no-innerhtml
                  innerHTML={message.html}
                ></div>
              </div>
            );
          }}
        </For>
      </div>
      <div class="relative">
        <input
          ref={(el) => (inputEl = el)}
          type="text"
          class="my-[0.25em] w-full"
          placeholder={
            isWatchingRoom()
              ? "Send a message as Admin (press / to focus)"
              : "Send a message (press / to focus)"
          }
          aria-label="Chat message"
          value={getChatInput()}
          onInput={(e) => {
            setChatInput(e.currentTarget.value);
            setChatting(e.currentTarget.value.length > 0);
          }}
          // "is typing" only while the input has focus
          onFocus={(e) => setChatting(e.currentTarget.value.length > 0)}
          onBlur={() => setChatting(false)}
          // native listener - must run before the suggestion listeners added in onMount,
          // otherwise accepting a suggestion with Enter would also send the message
          // oxlint-disable-next-line react/no-unknown-property
          on:keyup={(e) => {
            // suggestions change the value without an input event
            setChatInput(e.currentTarget.value);
            setChatting(e.currentTarget.value.length > 0);
            if (e.key !== "Enter") return;
            if (isAnyChatSuggestionVisible()) return;
            if (sendMessage(e.currentTarget.value)) {
              stickToBottom = true;
              setChatInput("");
            }
          }}
        />
      </div>
      <WhoIsTyping />
    </div>
  );
}

function WhoIsTyping(): JSXElement {
  const names = getChattingUserNames;
  return (
    <div class="h-3 px-1 text-xs text-sub">
      <Show when={names().length > 0}>
        <For each={names()}>
          {(name, i) => (
            <>
              <Show when={i() > 0}>
                {i() === names().length - 1 ? " and " : ", "}
              </Show>
              <span class="font-black">{name}</span>
            </>
          )}
        </For>
        {names().length === 1 ? " is typing..." : " are typing..."}
      </Show>
    </div>
  );
}
