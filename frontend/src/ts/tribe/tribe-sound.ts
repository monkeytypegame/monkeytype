import type { Howl } from "howler";
import { getHowl } from "../audio/howler";
import { getSelf } from "../states/tribe";
import { isTestActive } from "../test/engine/state";

const sources: Record<string, string> = {
  join: "/sound/tribe-sounds/join.wav",
  leave: "/sound/tribe-sounds/leave.wav",
  start: "/sound/tribe-sounds/start.wav",
  chat: "/sound/tribe-sounds/chat.wav",
  chat_mention: "/sound/tribe-sounds/chat_mention.wav",
  finish: "/sound/tribe-sounds/finish.wav",
  finish_win: "/sound/tribe-sounds/finish_win.wav",
  glow: "/sound/tribe-sounds/glow.wav",
  cd: "/sound/tribe-sounds/cd2.wav",
  cd_go: "/sound/tribe-sounds/cd_go2.wav",
};

// filled by load(): a sound played before it's loaded is skipped
const sounds: Partial<Record<string, Howl>> = {};

/**
 * Starts loading the sounds (about 1.6 MB): on connecting to tribe, so other
 * pages never fetch them. Safe to call again.
 */
export function load(): void {
  for (const [name, src] of Object.entries(sources)) {
    void getHowl(src).then((howl) => {
      sounds[name] = howl;
    });
  }
}

export function play(name: string): void {
  // no room sounds while typing: racing, or in a test of their own
  if (
    (getSelf()?.isTyping === true || isTestActive()) &&
    ["join", "leave", "chat", "chat_mention"].includes(name)
  ) {
    return;
  }
  if (!getSelf()?.isTyping && ["cd", "cd_go"].includes(name)) {
    return;
  }
  sounds[name]?.seek(0);
  sounds[name]?.play();
}
