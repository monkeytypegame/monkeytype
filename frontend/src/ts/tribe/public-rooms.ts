import type { Language } from "@monkeytype/schemas/languages";

import {
  PublicRoomData,
  ROOM_STATE,
  RoomConfig,
  RoomState,
  TribeMode,
} from "./types";

// the tribe server's limit (maxCustomRoomSize in its src/config.ts): change
// both together
export const MAX_CUSTOM_ROOM_SIZE = 50;

export type RoomFilters = {
  mode: RoomConfig["mode"] | "any";
  language: Language | "any";
  match: TribeMode["mode"] | "any";
  /** no race under way, and a free place */
  onlyJoinable: boolean;
};

export const noRoomFilters: RoomFilters = {
  mode: "any",
  language: "any",
  match: "any",
  onlyJoinable: false,
};

export function isRoomFull(room: PublicRoomData): boolean {
  return room.size >= MAX_CUSTOM_ROOM_SIZE;
}

export function filterRooms(
  rooms: PublicRoomData[],
  filters: RoomFilters,
): PublicRoomData[] {
  return rooms.filter(
    (room) =>
      (filters.mode === "any" || room.config.mode === filters.mode) &&
      (filters.language === "any" ||
        room.config.language === filters.language) &&
      (filters.match === "any" || room.tribeMode.mode === filters.match) &&
      (!filters.onlyJoinable ||
        (room.state === ROOM_STATE.LOBBY && !isRoomFull(room))),
  );
}

export function getRoomStatus(
  state: RoomState,
): "in lobby" | "racing" | "results" {
  if (state === ROOM_STATE.LOBBY) return "in lobby";
  if (
    state === ROOM_STATE.SHOWING_RESULTS ||
    state === ROOM_STATE.READY_TO_CONTINUE
  ) {
    return "results";
  }
  return "racing";
}

export function getMatchText(tribeMode: TribeMode): string {
  if (tribeMode.mode === "firstTo") {
    return `first to ${tribeMode.config.firstTo}`;
  }
  if (tribeMode.mode === "health") return `${tribeMode.config.health} health`;
  return "single race";
}

const quoteLengths = ["short", "medium", "long", "thicc"];

/** The mode and its length, eg. "time 30". */
export function getTestText(config: RoomConfig): string {
  if (config.mode === "time" || config.mode === "words") {
    const length = config.mode === "time" ? config.time : config.words;
    return `${config.mode} ${length === 0 ? "infinite" : length}`;
  }
  if (config.mode === "quote") {
    const lengths = quoteLengths.filter((_, length) =>
      (config.quoteLength as number[]).includes(length),
    );
    return lengths.length === quoteLengths.length || lengths.length === 0
      ? "quote"
      : `quote ${lengths.join(", ")}`;
  }
  return config.mode;
}

/** The settings that change the test, apart from its mode and language. */
export function getModifierTexts(config: RoomConfig): string[] {
  const ret: string[] = [];
  if (config.difficulty !== "normal") ret.push(config.difficulty);
  if (config.punctuation) ret.push("punctuation");
  if (config.numbers) ret.push("numbers");
  for (const funbox of config.funbox) ret.push(funbox.replaceAll("_", " "));
  if (config.lazyMode) ret.push("lazy mode");
  if (config.stopOnError !== "off") ret.push(`stop on ${config.stopOnError}`);
  if (config.minWpm !== "off") ret.push(`min ${config.minWpmCustomSpeed} wpm`);
  if (config.minAcc !== "off") ret.push(`min ${config.minAccCustom}% acc`);
  if (config.minBurst !== "off") {
    ret.push(`min ${config.minBurstCustomSpeed} wpm burst`);
  }
  return ret;
}
