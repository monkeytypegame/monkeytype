import { createMemo, createSignal } from "solid-js";
import { createStore, produce } from "solid-js/store";
import { createTrigger } from "../hooks/createTrigger";
import * as TribeTypes from "../tribe/types";
import type { FaSolidIcon } from "../types/font-awesome";

export const [getTribeUserSettingsUserId, setTribeUserSettingsUserId] =
  createSignal<string | null>(null);

const [getSocketId, setSocketId] = createSignal<string | undefined>(undefined);
const [getClientState, setClientState] = createSignal<TribeTypes.ClientState>(
  TribeTypes.CLIENT_STATE.DISCONNECTED,
);
const [getAutoReady, setAutoReady] = createSignal(false);

export { getSocketId, setSocketId, getClientState, setClientState };
export { getAutoReady, setAutoReady };

// true while auto-joining a room right after connecting, keeps the preloader visible
const [getIsJoiningRoom, setIsJoiningRoom] = createSignal(false);

export { getIsJoiningRoom, setIsJoiningRoom };

export type RaceParticipant = { id: string; name: string };

export type RacePosition = { position: number };

type Race = {
  // users that started the current/last race, kept after they leave the room
  participants: RaceParticipant[];
  positions: Record<string, RacePosition>;
  miniCrowns: TribeTypes.MiniCrowns | undefined;
  // the race's final positions ended the match
  matchOver: boolean;
  // health mode: the health each racer lost in this race
  damage: Record<string, number>;
};

function emptyRace(): Race {
  return {
    participants: [],
    positions: {},
    miniCrowns: undefined,
    matchOver: false,
    damage: {},
  };
}

const [store, setStore] = createStore<{
  room: TribeTypes.Room | undefined;
  race: Race;
}>({
  room: undefined,
  race: emptyRace(),
});

export type TribeView = "preloader" | "menu" | "lobby";

export const getTribeView = createMemo((): TribeView => {
  const state = getClientState();
  if (state === TribeTypes.CLIENT_STATE.IN_ROOM) return "lobby";
  if (state === TribeTypes.CLIENT_STATE.CONNECTED && !getIsJoiningRoom()) {
    return "menu";
  }
  return "preloader";
});

// preloader

export type TribePreloader = {
  icon: FaSolidIcon;
  spin: boolean;
  text: string;
  subtext: string;
  showReconnectButton: boolean;
};

function defaultPreloader(): TribePreloader {
  return {
    icon: "fa-circle-notch",
    spin: true,
    text: "Connecting to Tribe",
    subtext: "Please wait...",
    showReconnectButton: false,
  };
}

const [preloader, setPreloaderStore] =
  createStore<TribePreloader>(defaultPreloader());

export { preloader };

export function setPreloader(data: Partial<TribePreloader>): void {
  setPreloaderStore(data);
}

export function resetPreloader(): void {
  setPreloaderStore(defaultPreloader());
}

// getters

export function getRoom(): TribeTypes.Room | undefined {
  return store.room;
}

export function getRoomState(): TribeTypes.RoomState | undefined {
  return store.room?.state;
}

export const getSelf = createMemo((): TribeTypes.User | undefined => {
  const socketId = getSocketId();
  if (socketId === undefined) return undefined;
  return store.room?.users[socketId];
});

export function isLeader(): boolean {
  return getSelf()?.isLeader ?? false;
}

export function isInARoom(): boolean {
  return store.room !== undefined;
}

export function isRaceActive(): boolean {
  const s = store.room?.state;
  if (s === undefined) return false;
  return s === "RACE_ONGOING" || s === "RACE_ONE_FINISHED";
}

export function isDisconnected(): boolean {
  return getClientState() === TribeTypes.CLIENT_STATE.DISCONNECTED;
}

// room mutations

// The room moves on from the race whose result is shown (a race starts, back
// to the lobby, the room is left): the result is about to fade out. Fires
// before the room changes, so the result's tribe parts freeze as they were
const [trackResultFreeze, freezeResult] = createTrigger();
export { trackResultFreeze };

const RESULT_LEAVING_STATES = new Set<TribeTypes.RoomState>([
  TribeTypes.ROOM_STATE.LOBBY,
  TribeTypes.ROOM_STATE.RACE_INIT,
  TribeTypes.ROOM_STATE.RACE_COUNTDOWN,
]);

export function setRoom(room: TribeTypes.Room | undefined): void {
  if (room === undefined && store.room !== undefined) freezeResult();
  // root-level set replaces the room instead of merging into the previous one
  setStore({ room, race: emptyRace() });
}

function updateRoom(fn: (room: TribeTypes.Room) => void): void {
  if (store.room === undefined) return;
  setStore(
    "room",
    produce((room) => fn(room as TribeTypes.Room)),
  );
}

export function setRoomState(state: TribeTypes.RoomState): void {
  if (store.room?.state !== state && RESULT_LEAVING_STATES.has(state)) {
    freezeResult();
  }
  updateRoom((room) => {
    room.state = state;
  });
}

export function setRoomName(name: string): void {
  updateRoom((room) => {
    room.name = name;
  });
}

export function setRoomIsPrivate(isPrivate: boolean): void {
  updateRoom((room) => {
    room.isPrivate = isPrivate;
  });
}

export function setRoomConfig(config: TribeTypes.RoomConfig): void {
  updateRoom((room) => {
    room.config = config;
  });
}

export function setRoomTribeMode(tribeMode: TribeTypes.TribeMode): void {
  updateRoom((room) => {
    room.tribeMode = tribeMode;
    // the last match's wins and health don't carry over to a new mode
    for (const user of Object.values(room.users)) {
      delete user.wins;
      delete user.health;
    }
  });
}

/**
 * A match starts: everyone's wins reset, members start at 0 wins and, in
 * health mode, at the config's health.
 */
export function startMatch(members: string[]): void {
  updateRoom((room) => {
    const startingHealth =
      room.tribeMode.mode === "health"
        ? room.tribeMode.config.health
        : undefined;
    room.match = {
      members,
      wins: Object.fromEntries(members.map((id) => [id, 0])),
      ...(startingHealth !== undefined
        ? {
            health: Object.fromEntries(
              members.map((id) => [id, startingHealth]),
            ),
          }
        : {}),
    };
    for (const user of Object.values(room.users)) {
      if (members.includes(user.id)) {
        user.wins = 0;
        if (startingHealth !== undefined) user.health = startingHealth;
        else delete user.health;
      } else {
        delete user.wins;
        delete user.health;
      }
    }
  });
}

/** The match ended. The users keep their final wins until the next match starts. */
export function endMatch(): void {
  updateRoom((room) => {
    delete room.match;
  });
}

export function setRoomSeed(seed: number): void {
  updateRoom((room) => {
    room.seed = seed;
  });
}

export function setRoomMinMax(data: {
  maxWpm: number;
  maxRaw: number;
  minWpm: number;
  minRaw: number;
}): void {
  updateRoom((room) => {
    room.maxWpm = data.maxWpm;
    room.maxRaw = data.maxRaw;
    room.minWpm = data.minWpm;
    room.minRaw = data.minRaw;
  });
}

export function addUser(user: TribeTypes.User): void {
  updateRoom((room) => {
    room.users[user.id] = user;
    room.size = Object.keys(room.users).length;
  });
}

export function removeUser(userId: string): void {
  updateRoom((room) => {
    // oxlint-disable-next-line no-dynamic-delete
    delete room.users[userId];
    room.size = Object.keys(room.users).length;
    // a member who leaves stops being a member and loses their wins and health
    if (room.match !== undefined) {
      room.match.members = room.match.members.filter((id) => id !== userId);
      // oxlint-disable-next-line no-dynamic-delete
      delete room.match.wins[userId];
      // oxlint-disable-next-line no-dynamic-delete
      if (room.match.health !== undefined) delete room.match.health[userId];
    }
  });
}

/**
 * Merges the defined fields of `data` into the user. Undefined fields are ignored.
 */
export function updateUser(
  userId: string,
  data: Partial<Omit<TribeTypes.User, "id">>,
): void {
  updateRoom((room) => {
    const user = room.users[userId];
    if (user === undefined) return;
    for (const [key, value] of Object.entries(data)) {
      if (value === undefined) continue;
      // @ts-expect-error key is a valid user key
      user[key] = value;
    }
  });
}

export function setLeader(userId: string): void {
  updateRoom((room) => {
    const leader = room.users[userId];
    if (leader === undefined) return;
    for (const user of Object.values(room.users)) {
      delete user.isLeader;
    }
    leader.isLeader = true;
    leader.isAfk = false;
    leader.isReady = false;
  });
}

/**
 * Clears per-race data and marks the racing users as typing: during a match
 * the non-afk members, otherwise ready (or leading), non-afk users.
 */
export function resetUsersForRace(): void {
  updateRoom((room) => {
    const members = room.match?.members;
    for (const user of Object.values(room.users)) {
      delete user.result;
      delete user.progress;
      delete user.isFinished;
      delete user.isTyping;
      const racing =
        members !== undefined
          ? members.includes(user.id)
          : user.isReady === true || user.isLeader === true;
      if (racing && !user.isAfk) {
        user.isTyping = true;
        user.isFinished = false;
      }
    }
  });
  const participants = Object.values(store.room?.users ?? {})
    .filter((user) => user.isTyping)
    .map((user) => ({ id: user.id, name: user.name }));
  setStore("race", {
    participants,
    positions: {},
    miniCrowns: undefined,
    matchOver: false,
    damage: {},
  });
}

export function clearReadyFlags(): void {
  updateRoom((room) => {
    for (const user of Object.values(room.users)) {
      if (user.isReady) user.isReady = false;
    }
  });
}

export function setUserProgress(
  userId: string,
  progress: TribeTypes.UserProgress,
): void {
  updateRoom((room) => {
    const user = room.users[userId];
    if (user === undefined) return;
    user.progress = progress;
  });
}

export function setUserResult(
  userId: string,
  result: TribeTypes.Result | undefined,
): void {
  updateRoom((room) => {
    const user = room.users[userId];
    if (user === undefined) return;
    user.result = result;
    user.isFinished = true;
    user.isTyping = false;
  });
}

/**
 * The race's results are final: positions, wins and health. Eliminated members
 * leave the match: they aren't racers from the next race on.
 */
export function setFinalPositions(data: TribeTypes.FinalPositionsData): void {
  const racePositions: Record<string, RacePosition> = {};
  for (const [position, users] of Object.entries(data.positions)) {
    for (const user of users) {
      racePositions[user.id] = { position: parseInt(position) };
    }
  }
  updateRoom((room) => {
    for (const [id, userWins] of Object.entries(data.wins)) {
      const user = room.users[id];
      if (user !== undefined) user.wins = userWins;
      if (room.match !== undefined) room.match.wins[id] = userWins;
    }
    for (const [id, userHealth] of Object.entries(data.health)) {
      const user = room.users[id];
      if (user !== undefined) user.health = userHealth;
      if (room.match?.health !== undefined) room.match.health[id] = userHealth;
    }
    if (room.match !== undefined && data.eliminated.length > 0) {
      room.match.members = room.match.members.filter(
        (id) => !data.eliminated.includes(id),
      );
    }
  });
  setStore("race", {
    positions: racePositions,
    miniCrowns: data.miniCrowns,
    matchOver: data.matchOver,
    damage: data.damage,
  });
}

// match

/** A match is in progress and the last race didn't end it. */
export function isMatchInProgress(): boolean {
  return store.room?.match !== undefined && !store.race.matchOver;
}

/**
 * The number of wins dots: the room's first to, while a match is in progress
 * or its final wins are still shown. Undefined when there are no wins to show.
 */
export function getWinsDotsCount(): number | undefined {
  const tribeMode = store.room?.tribeMode;
  if (tribeMode?.mode !== "firstTo") return undefined;
  const hasWins =
    store.room?.match !== undefined ||
    Object.values(store.room?.users ?? {}).some(
      (user) => user.wins !== undefined,
    );
  return hasWins ? tribeMode.config.firstTo : undefined;
}

/**
 * The starting health the health bars are measured against: the room's
 * health, while a match is in progress or its final health is still shown.
 * Undefined when there is no health to show.
 */
export function getStartingHealth(): number | undefined {
  const tribeMode = store.room?.tribeMode;
  if (tribeMode?.mode !== "health") return undefined;
  const hasHealth =
    store.room?.match !== undefined ||
    Object.values(store.room?.users ?? {}).some(
      (user) => user.health !== undefined,
    );
  return hasHealth ? tribeMode.config.health : undefined;
}

/**
 * Members eliminated from the match in progress: still in the room, but no
 * longer racers.
 */
export function getEliminatedMembers(): RaceParticipant[] {
  const match = store.room?.match;
  if (match?.health === undefined) return [];
  return Object.values(store.room?.users ?? {})
    .filter(
      (user) =>
        match.health?.[user.id] !== undefined &&
        !match.members.includes(user.id),
    )
    .map((user) => ({ id: user.id, name: user.name }));
}

// race getters

export function getRaceParticipants(): RaceParticipant[] {
  return store.race.participants;
}

/**
 * The word the furthest race participant still typing is on: spectators
 * follow it. Undefined before anyone sent progress, or once all finished.
 */
export function getRaceLeaderWordIndex(): number | undefined {
  let leader: { wordIndex: number; letterIndex: number } | undefined;
  for (const participant of store.race.participants) {
    const user = store.room?.users[participant.id];
    const progress = user?.progress;
    if (user?.isFinished === true || progress === undefined) continue;
    if (
      leader === undefined ||
      progress.wordIndex > leader.wordIndex ||
      (progress.wordIndex === leader.wordIndex &&
        progress.letterIndex > leader.letterIndex)
    ) {
      leader = progress;
    }
  }
  return leader?.wordIndex;
}

/** Someone finished the race (the lobby shows the standings). */
export function hasAnyRaceParticipantFinished(): boolean {
  return store.race.participants.some(
    (participant) => store.room?.users[participant.id]?.isFinished === true,
  );
}

export function getRacePosition(userId: string): RacePosition | undefined {
  return store.race.positions[userId];
}

export function getMiniCrowns(): TribeTypes.MiniCrowns | undefined {
  return store.race.miniCrowns;
}

/** The health the user lost in the race. 0 when they lost none. */
export function getRaceDamage(userId: string): number {
  return store.race.damage[userId] ?? 0;
}

export function isRaceParticipant(userId: string | undefined): boolean {
  if (userId === undefined) return false;
  return store.race.participants.some((p) => p.id === userId);
}

// carets of the other players racing, on the local words (Words renders them)

export type TribeCaret = { id: string; name: string; error: boolean };

const [getTribeCarets, setTribeCarets] = createSignal<TribeCaret[]>([]);

export { getTribeCarets };

/** A caret for every other player typing in the race. */
export function initTribeCarets(): void {
  const socketId = getSocketId();
  setTribeCarets(
    Object.values(store.room?.users ?? {})
      .filter((user) => user.id !== socketId && user.isTyping === true)
      .map((user) => ({ id: user.id, name: user.name, error: false })),
  );
}

export function removeTribeCaret(userId: string): void {
  setTribeCarets((carets) => carets.filter((caret) => caret.id !== userId));
}

export function setTribeCaretError(userId: string, error: boolean): void {
  setTribeCarets((carets) =>
    carets.map((caret) =>
      caret.id === userId && caret.error !== error
        ? { ...caret, error }
        : caret,
    ),
  );
}

export function clearTribeCarets(): void {
  setTribeCarets([]);
}

/** Where a player's caret goes: their typed position. */
export function getTribeCaretTarget(
  userId: string,
): { wordIndex: number; letterIndex: number } | undefined {
  const progress = store.room?.users[userId]?.progress;
  if (progress === undefined) return undefined;
  return { wordIndex: progress.wordIndex, letterIndex: progress.letterIndex };
}

// room is idle - name, visibility and config can be changed
export function canEditRoom(): boolean {
  const state = store.room?.state;
  return (
    state === TribeTypes.ROOM_STATE.LOBBY ||
    state === TribeTypes.ROOM_STATE.READY_TO_CONTINUE
  );
}

// names of other users currently typing a chat message
export const getChattingUserNames = createMemo((): string[] =>
  Object.values(store.room?.users ?? {})
    .filter((user) => user.isChatting && user.id !== getSocketId())
    .map((user) => user.name),
);

// config sync - leader changed config, waiting for the server to confirm

export const [isConfigSyncing, setIsConfigSyncing] = createSignal(false);

// chat

export type ChatMessage = {
  id: number;
  isSystem: boolean;
  socketId: string | undefined;
  author: string | undefined;
  // escaped by the server, may contain mention and emoji markup
  html: string;
};

const maxChatMessages = 100;
let chatMessageId = 0;
const [chatMessages, setChatMessages] = createStore<ChatMessage[]>([]);

export function getChatMessages(): ChatMessage[] {
  return chatMessages;
}

export function addChatMessage(message: Omit<ChatMessage, "id">): void {
  setChatMessages((messages) =>
    [...messages, { ...message, id: chatMessageId++ }].slice(-maxChatMessages),
  );
}

export function clearChatMessages(): void {
  setChatMessages([]);
}

// shared between the lobby and result screen chat inputs
export const [getChatInput, setChatInput] = createSignal("");

// countdowns

// big countdown over the words, used by the finish and ready timers
export type TestCountdown = { text: string; faded: boolean };

export const [getTestCountdown, setTestCountdown] = createSignal<
  TestCountdown | undefined
>(undefined);

// small countdown next to the live stats, before the race starts
export const [getRaceCountdown, setRaceCountdown] = createSignal<
  string | undefined
>(undefined);

// timer above the result table, value is undefined while hidden
export type ResultsTimer = { label: string; value: string | undefined };

export const [getResultsTimer, setResultsTimer] = createSignal<ResultsTimer>({
  label: "Time left for everyone to finish",
  value: undefined,
});

// countdown to the next race of a match, in place of the result screen's
// bottom part, value is undefined while hidden
export const [getNextRaceCountdown, setNextRaceCountdown] = createSignal<
  string | undefined
>(undefined);
