import { createMemo, createSignal, For, JSXElement } from "solid-js";

import { showErrorNotification } from "../../../states/notifications";
import { AdminRoomDebug, runAction } from "../../../tribe/tribe-admin";
import { formatEventTime } from "../../../tribe/tribe-admin-debug";

// the server's limit
const maxMessageLength = 512;

/** A room's latest chat messages, and an input to write in it as "Admin". */
export function TribeAdminChat(props: {
  roomId: string;
  messages: NonNullable<AdminRoomDebug["chat"]>;
  onSent: () => void;
}): JSXElement {
  const [input, setInput] = createSignal("");
  const [isSending, setIsSending] = createSignal(false);
  const newestFirst = createMemo(() => props.messages.toReversed(), undefined, {
    // a refresh without a new message keeps the scroll position
    equals: (a, b) => JSON.stringify(a) === JSON.stringify(b),
  });

  const send = async (): Promise<void> => {
    const message = input().trim();
    if (message === "" || isSending()) return;
    setIsSending(true);
    try {
      await runAction({
        path: "chat",
        body: { roomId: props.roomId, message },
      });
      setInput("");
      props.onSent();
    } catch (e) {
      // stays in the input
      showErrorNotification((e as Error).message, {
        customTitle: "Tribe admin",
      });
    } finally {
      setIsSending(false);
    }
  };

  return (
    <div class="grid gap-2">
      {/* reversed: stays at the newest, which is at the bottom */}
      <div
        class="flex max-h-64 flex-col-reverse gap-1 overflow-y-auto text-xs"
        role="log"
      >
        <For
          each={newestFirst()}
          fallback={<div class="text-sub">No messages yet</div>}
        >
          {(message) => (
            <div class="wrap-anywhere text-text">
              <span class="mr-4 text-sub">{formatEventTime(message.at)}</span>
              {/* a player can be named Admin too */}
              <span class={message.isAdmin ? "text-error" : "text-sub"}>
                {message.from}:{" "}
              </span>
              {message.text}
            </div>
          )}
        </For>
      </div>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void send();
        }}
      >
        <input
          type="text"
          class="w-full"
          placeholder="Send a message as Admin"
          aria-label="Chat message"
          autocomplete="off"
          maxLength={maxMessageLength}
          value={input()}
          readOnly={isSending()}
          onInput={(e) => setInput(e.currentTarget.value)}
        />
      </form>
    </div>
  );
}
