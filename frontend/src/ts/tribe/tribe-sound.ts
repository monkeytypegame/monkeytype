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
  match_found: "/sound/tribe-sounds/match_found.wav",
  match_win: "/sound/tribe-sounds/match_win.wav",
  eliminated: "/sound/tribe-sounds/eliminated.wav",
  start: "/sound/tribe-sounds/start.wav",
  cd: "/sound/tribe-sounds/cd2.wav",
  cd_go: "/sound/tribe-sounds/cd_go2.wav",
  finish_timer: "/sound/tribe-sounds/finish_timer.wav",
  own_finish: "/sound/tribe-sounds/own_finish.wav",
  player_finish: "/sound/tribe-sounds/player_finish.wav",
  finish: "/sound/tribe-sounds/finish.wav",
  finish_win: "/sound/tribe-sounds/finish_win.wav",
  health_loss: "/sound/tribe-sounds/health_loss.wav",
  match_point: "/sound/tribe-sounds/match_point.wav",
  crown: "/sound/tribe-sounds/crown.wav",
  join: "/sound/tribe-sounds/join.wav",
  leave: "/sound/tribe-sounds/leave.wav",
  ready: "/sound/tribe-sounds/ready.wav",
  ready_timer: "/sound/tribe-sounds/ready_timer.wav",
  room_settings: "/sound/tribe-sounds/room_settings.wav",
  chat: "/sound/tribe-sounds/chat.wav",
  quick_chat: "/sound/tribe-sounds/quick_chat.wav",
  chat_mention: "/sound/tribe-sounds/chat_mention.wav",
  matchmaking_lost: "/sound/tribe-sounds/matchmaking_lost.wav",
  disconnected: "/sound/tribe-sounds/disconnected.wav",
};

export type TribeSoundName = keyof typeof sources;

// what happens around the player: silent while they type
const roomSounds = new Set<TribeSoundName>([
  "player_finish",
  "join",
  "leave",
  "ready",
  "ready_timer",
  "room_settings",
  "chat",
  "quick_chat",
  "chat_mention",
]);

// many players can finish at the same moment
const playerFinishGapMs = 100;
let lastPlayerFinishAt = -Infinity;

// filled by load(): a sound played before it's loaded is skipped
const sounds: Partial<Record<TribeSoundName, Howl>> = {};

/**
 * Starts loading the sounds (about 1.4 MB): on connecting to tribe, so other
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
  // practicing while a matchmaking room fills: players still come and go
  if (isMatchmakingPractice() || isPracticeShown()) {
    return isTestActive() && name !== "join" && name !== "leave";
  }
  const self = getSelf();
  if (self?.isTyping === true && self.isFinished !== true) {
    // about to race: just the quick chats, made for it
    return !(name === "quick_chat" && getRoomState() === "RACE_COUNTDOWN");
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
  sounds[name]?.seek(0);
  sounds[name]?.play();
}
