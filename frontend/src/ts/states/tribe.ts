import { createMemo, createSignal } from "solid-js";
import { createStore, produce } from "solid-js/store";
import * as TribeTypes from "../tribe/types";

export const [getTribeUserSettingsUserId, setTribeUserSettingsUserId] =
  createSignal<string | null>(null);

const [getSocketId, setSocketId] = createSignal<string | undefined>(undefined);
const [getClientState, setClientState] = createSignal<TribeTypes.ClientState>(
  TribeTypes.CLIENT_STATE.DISCONNECTED,
);
const [getAutoReady, setAutoReady] = createSignal(false);

export { getSocketId, setSocketId, getClientState, setClientState };
export { getAutoReady, setAutoReady };

const [store, setStore] = createStore<{ room: TribeTypes.Room | undefined }>({
  room: undefined,
});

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

export function setRoom(room: TribeTypes.Room | undefined): void {
  // root-level set replaces the room instead of merging into the previous one
  setStore({ room });
}

function updateRoom(fn: (room: TribeTypes.Room) => void): void {
  if (store.room === undefined) return;
  setStore(
    "room",
    produce((room) => fn(room as TribeTypes.Room)),
  );
}

export function setRoomState(state: TribeTypes.RoomState): void {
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
 * Clears per-race data and marks ready (or leading), non-afk users as typing.
 */
export function resetUsersForRace(): void {
  updateRoom((room) => {
    for (const user of Object.values(room.users)) {
      delete user.result;
      delete user.progress;
      delete user.isFinished;
      delete user.isTyping;
      if ((user.isReady || user.isLeader) && !user.isAfk) {
        user.isTyping = true;
        user.isFinished = false;
      }
    }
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

export function setUserPoints(userId: string, points: number): void {
  updateRoom((room) => {
    const user = room.users[userId];
    if (user === undefined) return;
    user.points = points;
  });
}
