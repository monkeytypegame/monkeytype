import { createMemo, createSignal } from "solid-js";

import {
  InputSuggestionEntry,
  InputSuggestions,
} from "../elements/input-suggestions";
import {
  showErrorNotification,
  showNoticeNotification,
} from "../states/notifications";
import {
  addChatMessage,
  getChatGeneration,
  getRoom,
  getSocketId,
  isWatchingRoom,
  setChatInput,
  getChatInput,
} from "../states/tribe";
import { getEmojiList } from "../utils/json-data";
import * as Misc from "../utils/misc";
import tribeSocket from "./tribe-socket";

const maxMessageLength = 512;
const messageCooldownMs = 500;

let lastMessageTimestamp = 0;

// suggestion data

const [emojiSuggestionData_, setEmojiSuggestionData] = createSignal<
  Record<string, InputSuggestionEntry>
>({});

let isEmojiListRequested = false;

/** The emoji suggestions; the first call fetches the emoji list. */
export function emojiSuggestionData(): Record<string, InputSuggestionEntry> {
  if (!isEmojiListRequested) {
    isEmojiListRequested = true;
    void getEmojiList().then((emojis) => {
      const data: Record<string, InputSuggestionEntry> = {};
      for (const emoji of emojis) {
        data[emoji.from] =
          emoji.type === "emoji"
            ? { display: emoji.from, textIcon: emoji.to }
            : { display: emoji.from, imageIcon: emoji.to };
      }
      setEmojiSuggestionData(data);
    });
  }
  return emojiSuggestionData_();
}

export const userSuggestionData = createMemo(
  (): Record<string, InputSuggestionEntry> => {
    const data: Record<string, InputSuggestionEntry> = {};
    for (const user of Object.values(getRoom()?.users ?? {})) {
      if (user.id === getSocketId()) continue;
      data[user.name] = { display: user.name, faIcon: "fa-user" };
    }
    return data;
  },
);

// suggestion lists of mounted chat inputs - quick restart must not fire while one is open
const activeSuggestions = new Set<InputSuggestions>();

/**
 * @returns cleanup function
 */
export function registerChatSuggestions(
  suggestions: InputSuggestions,
): () => void {
  activeSuggestions.add(suggestions);
  return () => {
    suggestions.destroy();
    activeSuggestions.delete(suggestions);
  };
}

export function isAnyChatSuggestionVisible(): boolean {
  return [...activeSuggestions].some((s) => s.isVisible());
}

// messages

async function insertImageEmoji(text: string): Promise<string> {
  const words = text.trim().split(" ");
  const big = words.length === 1;
  let emojis: Awaited<ReturnType<typeof getEmojiList>>;
  try {
    emojis = await getEmojiList();
  } catch {
    // the message still shows, its :emoji: codes as typed
    return text;
  }
  for (let i = 0; i < words.length; i++) {
    if (!/&#58;.+&#58;/g.test(words[i] as string)) continue;
    const emoji = emojis.find(
      (e) =>
        Misc.escapeHTML(e.from).toLowerCase() ===
        words[i]?.replace(/&#58;/g, "").toLowerCase(),
    );
    if (emoji === undefined) continue;
    if (emoji.type === "image") {
      words[i] =
        `<div class="inline-block bg-contain bg-center bg-no-repeat ${big ? "size-9" : "size-5"}" style="background-image: url('${emoji.to}')"></div>`;
    } else {
      words[i] =
        `<div class="${big ? "text-[2.25rem]" : ""}">${emoji.to}</div>`;
    }
  }
  return words.join(" ");
}

/**
 * @param html message escaped by the server, may contain mention markup
 */
export async function receiveMessage(
  isSystem: boolean,
  socketId: string | undefined,
  html: string,
  isAdmin = false,
): Promise<void> {
  // resolved now - the author might leave before the message is rendered again
  const author = isAdmin
    ? "Admin"
    : socketId !== undefined
      ? getRoom()?.users[socketId]?.name
      : undefined;
  const generation = getChatGeneration();
  const withEmoji = await insertImageEmoji(html);
  if (getChatGeneration() !== generation) return;
  addChatMessage({ isSystem, isAdmin, socketId, author, html: withEmoji });
}

/**
 * @returns true if the message was sent
 */
export function sendMessage(message: string): boolean {
  const msg = message.trim();
  if (msg === "") return false;
  if (msg.length > maxMessageLength) {
    showNoticeNotification(
      `Message cannot be longer than ${maxMessageLength} characters.`,
    );
    return false;
  }
  if (performance.now() < lastMessageTimestamp + messageCooldownMs) {
    return false;
  }
  lastMessageTimestamp = performance.now();
  if (isWatchingRoom()) {
    void sendAsAdmin(msg);
    return true;
  }
  setChatting(false);
  tribeSocket.out.room.chatMessage(msg);
  return true;
}

/** An admin watching the room writes in its chat, as "Admin". */
async function sendAsAdmin(message: string): Promise<void> {
  const roomId = getRoom()?.id;
  if (roomId === undefined) return;
  try {
    // only admins ever load it
    const { runAction } = await import("./tribe-admin");
    await runAction({ path: "chat", body: { roomId, message } });
  } catch (e) {
    showErrorNotification((e as Error).message, { customTitle: "Tribe" });
    // back in the input, unless something else was typed or watched since
    if (getRoom()?.id === roomId && getChatInput() === "") {
      setChatInput(message);
    }
  }
}

// what the server was last told: "is typing" shows for others while true
let isChattingSent = false;

/**
 * Tells the server whether this player is typing a chat message (others see
 * "is typing..."). True only while a chat input is focused and not empty;
 * sent only on a change.
 */
export function setChatting(isChatting: boolean): void {
  // nobody knows an admin is there
  if (isWatchingRoom()) return;
  if (isChatting === isChattingSent) return;
  isChattingSent = isChatting;
  tribeSocket.out.room.chattingUpdate(isChatting);
}

/** Out of the room: the next room starts with this player not chatting. */
export function resetChatting(): void {
  isChattingSent = false;
}
