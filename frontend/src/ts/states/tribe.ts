import { createMemo, createSignal } from "solid-js";
import { createStore, produce, unwrap } from "solid-js/store";
import { createTrigger } from "../hooks/createTrigger";
import * as TribeTypes from "../tribe/types";
import type { FaSolidIcon } from "../types/font-awesome";

export const [getTribeUserSettingsUserId, setTribeUserSettingsUserId] =
  createSignal<string | null>(null);

const [getSocketId, setSocketId] = createSignal<string | undefined>(undefined);
const [getClientState, setClientState] = createSignal<TribeTypes.ClientState>(
  TribeTypes.CLIENT_STATE.DISCONNECTED,
);

export { getSocketId, setSocketId, getClientState, setClientState };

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
  // first to mode: the racers this race gave a win
  gainedWin: string[];
  // racers who left once the race's (and match's) results were final: their
  // results stay shown as they were
  departed: Record<string, TribeTypes.User>;
};

function emptyRace(): Race {
  return {
    participants: [],
    positions: {},
    miniCrowns: undefined,
    matchOver: false,
    damage: {},
    gainedWin: [],
    departed: {},
  };
}

const [store, setStore] = createStore<{
  room: TribeTypes.Room | undefined;
  // an admin watching the room: not one of its users
  isWatching: boolean;
  race: Race;
  // health mode: the last match's eliminated members by the race that
  // eliminated them, the first eliminated first (each member its own group
  // when joined mid-match: the server's list has no races)
  // first (the server's order). Kept after the match ends, until the next one
  // starts
  eliminated: string[][];
  // the eliminated members' names, kept for those who leave the room
  eliminatedNames: Record<string, string>;
  // the current (or last) match's races with final positions
  matchRaces: number;
  // the last match's winners, from its end until the next match starts
  matchWinners: string[] | undefined;
  // why the last match was cancelled (no winners), until the next one starts
  matchCancelReason: string | undefined;
}>({
  room: undefined,
  isWatching: false,
  race: emptyRace(),
  eliminated: [],
  eliminatedNames: {},
  matchRaces: 0,
  matchWinners: undefined,
  matchCancelReason: undefined,
});

// the admission queue, from system_queue; undefined while disconnected
export const [getQueue, setQueue] = createSignal<
  TribeTypes.SystemQueue | undefined
>(undefined);

/** Waiting in the admission queue: joining, creating and matchmaking wait. */
export function isWaitingInQueue(): boolean {
  return getQueue()?.admitted === false;
}

export type TribeView = "preloader" | "queue" | "menu" | "lobby";

export const getTribeView = createMemo((): TribeView => {
  const state = getClientState();
  if (state === TribeTypes.CLIENT_STATE.IN_ROOM) return "lobby";
  if (state === TribeTypes.CLIENT_STATE.CONNECTED) {
    // before a pending join: it waits for the queue
    if (isWaitingInQueue()) return "queue";
    if (!getIsJoiningRoom()) return "menu";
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

const userIdsByKey = createMemo(
  () =>
    new Map(
      Object.values(store.room?.users ?? {}).map((user) => [user.key, user.id]),
    ),
);

/** Race ticks name users by their short key. Undefined once they left. */
export function getUserIdByKey(key: string): string | undefined {
  return userIdsByKey().get(key);
}

export function isLeader(): boolean {
  return getSelf()?.isLeader ?? false;
}

export function isInARoom(): boolean {
  return store.room !== undefined;
}

/**
 * An admin watching the room (from the admin page): isInARoom, but not one of
 * its users, so there's no getSelf. Its players don't know.
 */
export function isWatchingRoom(): boolean {
  return store.isWatching;
}

/** A matchmaking room: the server runs it, there's no leader and no chat. */
export function isMatchmakingRoom(): boolean {
  return store.room?.type === "mm";
}

/**
 * A matchmaking room before its match: the long first countdown, which
 * players still join and may leave freely.
 */
export function isMatchmakingWaiting(): boolean {
  return (
    isMatchmakingRoom() &&
    store.room?.match === undefined &&
    store.room?.state === TribeTypes.ROOM_STATE.RACE_COUNTDOWN
  );
}

/**
 * Eliminated from a matchmaking match that is still on: spectates its races
 * on the tribe page until it ends.
 */
export function isMatchmakingSpectating(): boolean {
  const id = getSocketId();
  return (
    isMatchmakingRoom() &&
    store.room?.match !== undefined &&
    id !== undefined &&
    store.eliminated.some((group) => group.includes(id))
  );
}

// a waiting matchmaking room locked at 5s: its race words are out, joins
// closed. Unlocked again if it drops below 2 players
export const [isMatchmakingLocked, setMatchmakingLocked] = createSignal(false);

/**
 * A waiting matchmaking room before it locks: the race has no words yet,
 * the test page runs practice tests of the queue's settings.
 */
export function isMatchmakingPractice(): boolean {
  return isMatchmakingWaiting() && !isMatchmakingLocked();
}

/**
 * The test page shows a matchmaking practice (its test or result), not a
 * race. Set as the test page swaps a new test in while faded out, so the
 * race's parts appear and go with the test, not as the room locks or unlocks.
 */
export const [isPracticeShown, setPracticeShown] = createSignal(false);

/** The test page's test is the room's race (not a matchmaking practice). */
export function isTribeTest(): boolean {
  return isInARoom() && !isMatchmakingPractice();
}

// when the user joined the current matchmaking room (performance.now())
export const [getMatchmakingJoinedAt, setMatchmakingJoinedAt] = createSignal<
  number | undefined
>(undefined);

// the server's matchmaking queues, fetched on connect
export const [getMatchmakingQueues, setMatchmakingQueues] = createSignal<
  TribeTypes.MatchmakingQueue[]
>([]);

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

/**
 * @param options.freeze leaving the room fades the result out: its tribe
 * parts freeze as they were. A disconnect keeps the result shown, so they go
 * (false)
 * @param options.isWatching an admin watching the room, not in it
 */
export function setRoom(
  room: TribeTypes.Room | undefined,
  options: { freeze?: boolean; isWatching?: boolean } = {},
): void {
  if (
    room === undefined &&
    store.room !== undefined &&
    options.freeze !== false
  ) {
    freezeResult();
  }
  setMatchmakingLocked(false);
  setPracticeShown(false);
  // root-level set replaces the room instead of merging into the previous one
  setStore({
    room,
    isWatching: options.isWatching === true,
    race: emptyRace(),
    eliminated: (room?.match?.eliminated ?? []).map((id) => [id]),
    eliminatedNames: Object.fromEntries(
      (room?.match?.eliminated ?? []).flatMap((id) => {
        const name = room?.users[id]?.name;
        return name !== undefined ? [[id, name]] : [];
      }),
    ),
    matchRaces: room?.match?.races ?? 0,
    matchWinners: undefined,
    matchCancelReason: undefined,
  });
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
  setStore({
    eliminated: [],
    eliminatedNames: {},
    matchRaces: 0,
    matchWinners: undefined,
    matchCancelReason: undefined,
  });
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
  setStore({
    eliminated: [],
    eliminatedNames: {},
    matchRaces: 0,
    matchWinners: undefined,
    matchCancelReason: undefined,
  });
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

/**
 * The match ended, won by `winners`, or cancelled (no winners) for
 * `cancelReason`. The users keep their final wins until the next match
 * starts.
 */
export function endMatch(winners: string[] = [], cancelReason?: string): void {
  updateRoom((room) => {
    delete room.match;
  });
  setStore({ matchWinners: winners, matchCancelReason: cancelReason });
}

export function setRoomSeed(seed: number): void {
  updateRoom((room) => {
    room.seed = seed;
  });
}

export function setRoomMinMax(data: TribeTypes.RoomWpmRange): void {
  updateRoom((room) => {
    room.maxWpm = data.maxWpm;
    room.maxRaw = data.maxRaw;
    room.minWpm = data.minWpm;
    room.minRaw = data.minRaw;
  });
}

export function addUser(user: TribeTypes.User): void {
  // joined a waiting matchmaking room: races with everyone
  const racing = isMatchmakingWaiting();
  updateRoom((room) => {
    room.users[user.id] = racing
      ? { ...user, isTyping: true, isFinished: false }
      : user;
    room.size = Object.keys(room.users).length;
  });
  if (racing) {
    setStore("race", "participants", (participants) => [
      ...participants,
      { id: user.id, name: user.name },
    ]);
  }
}

export function removeUser(userId: string): void {
  // left after the final results (of the match, or the race that eliminated
  // them): their row stays as it was
  const user = store.room?.users[userId];
  if (
    user !== undefined &&
    store.race.positions[userId] !== undefined &&
    (!isMatchInProgress() ||
      store.eliminated.some((group) => group.includes(userId)))
  ) {
    setStore("race", "departed", userId, structuredClone(unwrap(user)));
  }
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
  // left a waiting matchmaking room: gone, not even in the results
  if (isMatchmakingWaiting()) {
    setStore("race", "participants", (participants) =>
      participants.filter((p) => p.id !== userId),
    );
  }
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
    leader.isReady = false;
  });
}

/**
 * Clears per-race data and marks the racing users as typing: during a match
 * the members not spectating, otherwise ready (or leading) users not spectating.
 */
export function resetUsersForRace(): void {
  updateRoom((room) => {
    const members = room.match?.members;
    for (const user of Object.values(room.users)) {
      delete user.result;
      delete user.progress;
      delete user.isFinished;
      delete user.isTyping;
      // a matchmaking room has no ready-up: everyone races
      const racing =
        members !== undefined
          ? members.includes(user.id)
          : room.type === "mm" ||
            user.isReady === true ||
            user.isLeader === true;
      if (racing && !user.isSpectating) {
        user.isTyping = true;
        user.isFinished = false;
      }
    }
  });
  startRaceData();
}

/**
 * Starts the race's data: the typing users are its participants. Joining
 * mid-race, the room's users come typing already.
 */
export function startRaceData(): void {
  const participants = Object.values(store.room?.users ?? {})
    .filter((user) => user.isTyping)
    .map((user) => ({ id: user.id, name: user.name }));
  setStore("race", {
    participants,
    positions: {},
    miniCrowns: undefined,
    matchOver: false,
    damage: {},
    gainedWin: [],
    departed: {},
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
  const gainedWin = Object.entries(data.wins)
    .filter(([id, userWins]) => {
      const previous =
        store.room?.match?.wins[id] ?? store.room?.users[id]?.wins ?? 0;
      return userWins > previous;
    })
    .map(([id]) => id);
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
  // those eliminated together share their place in the match
  if (data.eliminated.length > 0) {
    setStore("eliminated", (eliminated) => [
      ...eliminated
        .map((group) => group.filter((id) => !data.eliminated.includes(id)))
        .filter((group) => group.length > 0),
      [...data.eliminated],
    ]);
    for (const id of data.eliminated) {
      const name = store.room?.users[id]?.name;
      if (name !== undefined) setStore("eliminatedNames", id, name);
    }
  }
  setStore("race", {
    positions: racePositions,
    miniCrowns: data.miniCrowns,
    matchOver: data.matchOver,
    damage: data.damage,
    gainedWin,
  });
  if (store.room?.match !== undefined) {
    setStore("matchRaces", (races) => races + 1);
  }
}

// match

/** A match is in progress and the last race didn't end it. */
export function isMatchInProgress(): boolean {
  return store.room?.match !== undefined && !store.race.matchOver;
}

/**
 * The results header's match: the race shown (or the match's end), its
 * winners, and who is a win away from the match. Undefined outside a match of
 * several races (and before the first one).
 */
export type MatchStatus = {
  mode: "firstTo" | "health";
  firstTo: number | undefined;
  over: boolean;
  // the match ended without a winner: why (the server's reason code)
  cancelReason: string | undefined;
  // the race shown: the one being raced, or the last one finished
  race: number;
  // the race's winners, or the match's once it's over (ids)
  winners: string[];
  // firstTo: members a race win away from winning the match (ids)
  matchPoint: string[];
};

export function getMatchStatus(): MatchStatus | undefined {
  const tribeMode = store.room?.tribeMode;
  if (tribeMode === undefined || tribeMode.mode === "single") return undefined;
  const match = store.room?.match;
  const over = store.race.matchOver || store.matchWinners !== undefined;
  if (match === undefined && !over) return undefined;
  const raceWinners = getRaceWinners();
  const isRaceFinal = Object.keys(store.race.positions).length > 0;
  const firstTo =
    tribeMode.mode === "firstTo" ? tribeMode.config.firstTo : undefined;
  const matchPoint =
    over || match === undefined || firstTo === undefined
      ? []
      : match.members.filter((id) => match.wins[id] === firstTo - 1);
  return {
    mode: tribeMode.mode,
    firstTo,
    over,
    cancelReason: store.matchCancelReason,
    // over: the race that ended it (none raced after it)
    race: store.matchRaces + (isRaceFinal || over ? 0 : 1),
    winners:
      over && store.matchWinners !== undefined && store.matchWinners.length > 0
        ? store.matchWinners
        : raceWinners,
    matchPoint,
  };
}

/**
 * A matchmaking match of one race (single mode) once it's over: its winners,
 * or why it was cancelled. Undefined before then, and outside matchmaking.
 */
export function getMatchmakingRaceOutcome():
  | { winners: string[]; cancelReason: string | undefined }
  | undefined {
  if (!isMatchmakingRoom() || store.room?.tribeMode.mode !== "single") {
    return undefined;
  }
  const cancelReason = store.matchCancelReason;
  if (!store.race.matchOver && cancelReason === undefined) return undefined;
  return { winners: getRaceWinners(), cancelReason };
}

/** The race's winners (ids), once its positions are final: none before. */
export function getRaceWinners(): string[] {
  return Object.entries(store.race.positions)
    .filter(([, p]) => p.position === 1)
    .map(([id]) => id);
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
 * Members eliminated from the last match, the latest eliminated first, also
 * those who left the room since. Shown until the next match starts.
 */
export function getEliminatedMembers(): RaceParticipant[] {
  return store.eliminated
    .flat()
    .reverse()
    .flatMap((id) => {
      const name = store.eliminatedNames[id] ?? store.room?.users[id]?.name;
      return name !== undefined ? [{ id, name }] : [];
    });
}

// race getters

export function getRaceParticipants(): RaceParticipant[] {
  return store.race.participants;
}

/**
 * A race participant: in the room, or left once the results were final.
 */
export function getRaceUser(userId: string): TribeTypes.User | undefined {
  return store.room?.users[userId] ?? store.race.departed[userId];
}

/** The race's participants still in the room, or left after the results. */
export function getRacers(): TribeTypes.User[] {
  return store.race.participants.flatMap((p) => {
    const user = getRaceUser(p.id);
    return user !== undefined ? [user] : [];
  });
}

/** Someone finished the race (the lobby shows the standings). */
export function hasAnyRaceParticipantFinished(): boolean {
  return store.race.participants.some(
    (participant) => store.room?.users[participant.id]?.isFinished === true,
  );
}

/** The race is over, but a racer still in the room has no result yet. */
export function isAwaitingResults(): boolean {
  if (store.room?.state !== TribeTypes.ROOM_STATE.RACE_AWAITING_RESULTS) {
    return false;
  }
  return store.race.participants.some((participant) => {
    const user = store.room?.users[participant.id];
    return user !== undefined && user.isFinished !== true;
  });
}

export function getRacePosition(userId: string): RacePosition | undefined {
  return store.race.positions[userId];
}

export function getMiniCrowns(): TribeTypes.MiniCrowns | undefined {
  return store.race.miniCrowns;
}

/** First to mode: the race gave the user a win. */
export function hasGainedWin(userId: string): boolean {
  return store.race.gainedWin.includes(userId);
}

/**
 * The race ended a match of several races: each racer's place in the match,
 * equal places shared (1st, 2nd, 2nd, 4th). By wins, or in health mode by
 * when each was eliminated (the last one standing 1st, those eliminated by
 * the same race together). Undefined otherwise: places are the race's.
 */
export function getMatchPlacements(): Record<string, number> | undefined {
  if (!store.race.matchOver) return undefined;
  const ids = [
    ...new Set([
      ...store.race.participants.map((p) => p.id),
      ...store.eliminated.flat(),
    ]),
  ];
  // groups of equal place, the best first
  let groups: string[][];
  if (getWinsDotsCount() !== undefined) {
    const wins = (id: string): number => getRaceUser(id)?.wins ?? 0;
    const byWins = new Map<number, string[]>();
    for (const id of ids) {
      byWins.set(wins(id), [...(byWins.get(wins(id)) ?? []), id]);
    }
    groups = [...byWins.entries()]
      .sort(([a], [b]) => b - a)
      .map(([, group]) => group);
  } else if (store.eliminated.length > 0) {
    const eliminated = new Set(store.eliminated.flat());
    const standing = ids.filter((id) => !eliminated.has(id));
    groups = [standing, ...[...store.eliminated].reverse()];
  } else {
    return undefined;
  }
  const placements: Record<string, number> = {};
  let placed = 0;
  for (const group of groups) {
    for (const id of group) placements[id] = placed + 1;
    placed += group.length;
  }
  return placements;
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

export type TribeCaret = {
  id: string;
  name: string;
  discordId?: string;
  discordAvatar?: string;
  error: boolean;
  /** mistakes reported so far: each one flashes the caret */
  mistakes: number;
};

const [getTribeCarets, setTribeCarets] = createSignal<TribeCaret[]>([]);

export { getTribeCarets };

/** A caret for every other player typing in the race. */
export function initTribeCarets(): void {
  const socketId = getSocketId();
  setTribeCarets(
    Object.values(store.room?.users ?? {})
      .filter((user) => user.id !== socketId && user.isTyping === true)
      .map((user) => ({
        id: user.id,
        name: user.name,
        discordId: user.discordId,
        discordAvatar: user.discordAvatar,
        error: false,
        mistakes: 0,
      })),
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

/** The player made a mistake: their caret flashes. */
export function flashTribeCaretMistake(userId: string): void {
  setTribeCarets((carets) =>
    carets.map((caret) =>
      caret.id === userId ? { ...caret, mistakes: caret.mistakes + 1 } : caret,
    ),
  );
}

export function clearTribeCarets(): void {
  setTribeCarets([]);
}

/** Where a player's caret goes: their typed position. */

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
  /** written by an admin watching the room */
  isAdmin?: boolean;
  socketId: string | undefined;
  author: string | undefined;
  // escaped by the server, may contain mention and emoji markup
  html: string;
};

const maxChatMessages = 100;
let chatMessageId = 0;
// a plain signal, not a store: each message keeps its object, so a keyed list
// appends and drops rows instead of rewriting every row once the cap is hit
const [chatMessages, setChatMessages] = createSignal<ChatMessage[]>([]);

export function getChatMessages(): ChatMessage[] {
  return chatMessages();
}

export function addChatMessage(message: Omit<ChatMessage, "id">): void {
  setChatMessages((messages) =>
    [...messages, { ...message, id: chatMessageId++ }].slice(-maxChatMessages),
  );
}

// bumped on every clear: a message still being built when the chat was
// cleared (the room left) must not land in the next room's chat
let chatGeneration = 0;

export function getChatGeneration(): number {
  return chatGeneration;
}

export function clearChatMessages(): void {
  chatGeneration++;
  setChatMessages([]);
}

// someone said "ready" in chat: the ready button pulses until the next race
export const [isReadyRequested, setIsReadyRequested] = createSignal(false);

/** Not ready yet, and could be: the leader starts the race instead. */
export function canGetReady(): boolean {
  const self = getSelf();
  return (
    self !== undefined &&
    self.isLeader !== true &&
    self.isReady !== true &&
    self.isSpectating !== true &&
    // no readying up until the match ends
    !isMatchInProgress()
  );
}

// shared between the lobby and result screen chat inputs
export const [getChatInput, setChatInput] = createSignal("");

// countdowns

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
