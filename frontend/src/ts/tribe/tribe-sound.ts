import type { Howl } from "howler";
import { getHowl } from "../audio/howler";
import { getConfig } from "../config/store";
import {
  getRoomState,
  getSelf,
  isMatchmakingPractice,
  isPracticeShown,
} from "../states/tribe";
import { isTestActive } from "../test/engine/state";

// written by scripts/tribe-sounds.ts
const sources = {
  match_win: "/sound/tribe-sounds/match_win.wav",
  eliminated: "/sound/tribe-sounds/eliminated.wav",
  start: "/sound/tribe-sounds/start.wav",
  cd: "/sound/tribe-sounds/cd2.wav",
  cd_go: "/sound/tribe-sounds/cd_go2.wav",
  finish_timer: "/sound/tribe-sounds/finish_timer.wav",
  // the same as getting ready
  player_finish: "/sound/tribe-sounds/ready.wav",
  finish: "/sound/tribe-sounds/finish.wav",
  finish_win: "/sound/tribe-sounds/finish_win.wav",
  health_loss: "/sound/tribe-sounds/health_loss.wav",
  match_point: "/sound/tribe-sounds/match_point.wav",
  join: "/sound/tribe-sounds/join.wav",
  leave: "/sound/tribe-sounds/leave.wav",
  ready: "/sound/tribe-sounds/ready.wav",
  timer_tick: "/sound/tribe-sounds/timer_tick.wav",
  chat: "/sound/tribe-sounds/chat.wav",
  quick_chat: "/sound/tribe-sounds/quick_chat.wav",
  chat_mention: "/sound/tribe-sounds/chat_mention.wav",
  matchmaking_lost: "/sound/tribe-sounds/matchmaking_lost.wav",
  disconnected: "/sound/tribe-sounds/disconnected.wav",
  connected: "/sound/tribe-sounds/connected.wav",
};

export type TribeSoundName = keyof typeof sources;

// what happens around the player: silent while they type
const roomSounds = new Set<TribeSoundName>([
  "player_finish",
  "join",
  "leave",
  "ready",
  "timer_tick",
  "chat",
  "quick_chat",
  "chat_mention",
]);

// many players can finish at the same moment
const playerFinishGapMs = 100;
let lastPlayerFinishAt = -Infinity;

// a system message comes just before or after the event it's about
const systemChatDelayMs = 100;
const systemChatGapMs = 300;
let lastPlayedAt = -Infinity;
let systemChatTimer: ReturnType<typeof setTimeout> | undefined;

// filled by load(): a sound played before it's loaded is skipped
const sounds: Partial<Record<TribeSoundName, Howl>> = {};

/**
 * Starts loading the sounds (about 1.8 MB): on connecting to tribe, so other
 * pages never fetch them. Safe to call again.
 */
export function load(): void {
  for (const [name, src] of Object.entries(sources)) {
    void getHowl(src).then((howl) => {
      sounds[name as TribeSoundName] = howl;
    });
  }
}

function isMuted(name: TribeSoundName): boolean {
  if (!roomSounds.has(name)) return false;
  // practicing while a matchmaking room fills: players still come and go, and
  // its countdown runs
  if (isMatchmakingPractice() || isPracticeShown()) {
    return isTestActive() && !["join", "leave", "timer_tick"].includes(name);
  }
  const self = getSelf();
  if (self?.isTyping === true && self.isFinished !== true) {
    // about to race: just its countdown and the quick chats, made for it
    if (getRoomState() !== "RACE_COUNTDOWN") return true;
    return name !== "quick_chat" && name !== "timer_tick";
  }
  // in a test of their own
  return isTestActive();
}

export function play(name: TribeSoundName): void {
  if (!getConfig.tribeSounds || isMuted(name)) return;
  // out of the room right after winning it: the fanfare says enough
  if (name === "leave" && sounds.match_win?.playing() === true) return;
  if (name === "player_finish") {
    const now = performance.now();
    if (now - lastPlayerFinishAt < playerFinishGapMs) return;
    lastPlayerFinishAt = now;
  }
  // it ticks every second: no reason to skip a system message's sound
  if (name !== "timer_tick") lastPlayedAt = performance.now();
  sounds[name]?.seek(0);
  sounds[name]?.play();
}

/** Waits for the sound: connecting is what starts loading them. */
export async function playConnected(): Promise<void> {
  // straight from a link: held back by the browser until the first click
  if (!(navigator.userActivation?.hasBeenActive ?? true)) return;
  sounds.connected = await getHowl(sources.connected);
  play("connected");
}

/**
 * The chat sound for a system message, unless what it's about has a sound of
 * its own (eg. a player joining).
 */
export function playSystemChat(): void {
  if (systemChatTimer !== undefined) return;
  systemChatTimer = setTimeout(() => {
    systemChatTimer = undefined;
    if (performance.now() - lastPlayedAt >= systemChatGapMs) play("chat");
  }, systemChatDelayMs);
}
