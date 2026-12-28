import { createSignal } from "solid-js";

import { getRoutePage } from "../states/router";
import {
  getRaceParticipants,
  getRoom,
  getSelf,
  getSocketId,
  isMatchmakingPractice,
  isPracticeShown,
  isRaceActive,
} from "../states/tribe";
import { isAnyPopupVisible } from "../utils/misc";
import TribeSocket from "./tribe-socket";
import * as TribeSound from "./tribe-sound";
import * as TribeTypes from "./types";

export const QUICK_CHATS: Record<
  TribeTypes.QuickChatSet,
  readonly [string, string, string, string]
> = {
  countdown: ["good luck", "let's go!", "watch this", "100% acc only"],
  finished: ["wow!", "too easy", "damn", "take your time"],
  race: ["nice one", "so close", "one more", "next one's mine"],
  match: ["gg", "gg wp", "rematch?", "thanks for playing"],
};

// above the server's 250ms: network jitter mustn't bring two sends closer
const sendCooldownMs = 300;
// how long a quick chat floats above its sender's name
export const quickChatDurationMs = 1000;

const QUICK_CHAT_KEYS: Record<string, number> = {
  Digit1: 0,
  Digit2: 1,
  Digit3: 2,
  Digit4: 3,
  Numpad1: 0,
  Numpad2: 1,
  Numpad3: 2,
  Numpad4: 3,
};

/**
 * The set this player can send now, on the test page: the countdown's while
 * waiting to race, the finished set once done racing while others still
 * race, then the race's or the match's once the results are final. None for
 * spectators and players who aren't in the race.
 */
export function getQuickChatSet(): TribeTypes.QuickChatSet | undefined {
  const room = getRoom();
  const self = getSelf();
  if (room === undefined || self === undefined) return undefined;
  // a matchmaking practice (still shown just after the room locks) isn't a race
  if (
    getRoutePage() !== "test" ||
    isMatchmakingPractice() ||
    isPracticeShown()
  ) {
    return undefined;
  }
  if (!getRaceParticipants().some((p) => p.id === self.id)) return undefined;
  switch (room.state) {
    case "RACE_COUNTDOWN":
      return self.isTyping === true ? "countdown" : undefined;
    case "RACE_ONGOING":
    case "RACE_ONE_FINISHED":
    case "RACE_AWAITING_RESULTS":
      return self.isTyping === true ? undefined : "finished";
    case "SHOWING_RESULTS":
    case "READY_TO_CONTINUE":
      return room.match === undefined ? "match" : "race";
    default:
      return undefined;
  }
}

let lastSentAt = -Infinity;

function sendQuickChat(index: number): void {
  const set = getQuickChatSet();
  if (set === undefined) return;
  const now = performance.now();
  if (now - lastSentAt < sendCooldownMs) return;
  lastSentAt = now;
  TribeSocket.out.room.quickChat({ set, index });
}

/** Keys 1-4 send the current set's quick chats (not while typing elsewhere). */
export function onQuickChatKeydown(e: KeyboardEvent): void {
  const index = QUICK_CHAT_KEYS[e.code];
  if (index === undefined) return;
  if (e.repeat || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return;
  // the words input takes no text before the race starts (keydown blocks it)
  const target = e.target as HTMLElement | null;
  const isTextField =
    (target?.closest("input, textarea, select, [contenteditable]") ?? null) !==
    null;
  if (isTextField && target?.id !== "wordsInput") return;
  if (isAnyPopupVisible()) return;
  if (getQuickChatSet() === undefined) return;
  sendQuickChat(index);
}

// floating quick chats

type FloatingQuickChat = { key: number; userId: string; text: string };

const [getFloatingQuickChats, setFloatingQuickChats] = createSignal<
  FloatingQuickChat[]
>([]);

let nextKey = 0;
const removalTimers = new Set<ReturnType<typeof setTimeout>>();

/** A received quick chat floats above its sender's name for a second. */
export function showQuickChat(chat: TribeTypes.QuickChatIn): void {
  const text = QUICK_CHATS[chat.set]?.[chat.index];
  if (text === undefined) return;
  // the finished set never reaches players still racing
  if (chat.set === "finished" && isRaceActive() && getSelf()?.isTyping) {
    return;
  }
  // like chat messages: others' only
  if (chat.userId !== getSocketId()) TribeSound.play("quick_chat");
  const key = nextKey++;
  setFloatingQuickChats((chats) => [
    ...chats,
    { key, userId: chat.userId, text },
  ]);
  const timer = setTimeout(() => {
    removalTimers.delete(timer);
    setFloatingQuickChats((chats) => chats.filter((c) => c.key !== key));
  }, quickChatDurationMs);
  removalTimers.add(timer);
}

export function getUserQuickChats(userId: string): FloatingQuickChat[] {
  return getFloatingQuickChats().filter((chat) => chat.userId === userId);
}

export function clearQuickChats(): void {
  for (const timer of removalTimers) clearTimeout(timer);
  removalTimers.clear();
  setFloatingQuickChats([]);
}
