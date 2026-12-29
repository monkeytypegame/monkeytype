import Socket from "../socket";
import { request } from "../request";
import * as TribeTypes from "../../types";

type GetPublicRoomsResponse = {
  /** none when rate limited */
  rooms?: TribeTypes.PublicRoomData[];
};

async function getPublicRooms(
  _page: number,
  search: string,
): Promise<GetPublicRoomsResponse> {
  return request("room_get_public_rooms", { page: 0, search });
}

type JoinRoomResponse = {
  status?: string;
  room?: TribeTypes.Room;
};

async function join(
  roomId: string,
  fromBrowser: boolean,
): Promise<JoinRoomResponse> {
  return request("room_join", { roomId, fromBrowser });
}

/** An admin watches a room; it comes as room_joined. A notice says why not. */
async function watch(
  roomId: string,
  ticket: string,
): Promise<{ status: "ok" | "failed" }> {
  return request("room_watch", { roomId, ticket });
}

function init(): void {
  Socket.emit("room_init_race");
}

function readyUpdate(): void {
  Socket.emit("room_ready_update");
}

function initRaceOut(): void {
  Socket.emit("room_init_race");
}

function banUser(userId: string): void {
  Socket.emit("room_ban_user", {
    userId,
  });
}

function giveLeader(userId: string): void {
  Socket.emit("room_give_leader", {
    userId,
  });
}

function raceTickOut(tick: TribeTypes.RaceTickOut): void {
  Socket.emit("room_race_tick", tick);
}

function spectatingUpdate(isSpectating: boolean): void {
  Socket.emit("room_spectating_update", { isSpectating });
}

function chattingUpdate(isChatting: boolean): void {
  Socket.emit("room_chatting_update", {
    isChatting,
  });
}

function chatMessageOut(message: string): void {
  Socket.emit("room_chat_message", {
    message,
  });
}

function quickChatOut(chat: TribeTypes.QuickChatOut): void {
  Socket.emit("room_quick_chat", chat);
}

function updateConfig(config: TribeTypes.RoomConfig): void {
  Socket.emit("room_update_config", { config });
}

function updateTribeMode(tribeMode: TribeTypes.TribeMode): void {
  Socket.emit("room_update_tribe_mode", { tribeMode });
}

function result(result: TribeTypes.ResultOut): void {
  Socket.emit("room_result", { result });
}

/** The answer says whether it worked; the room comes as room_joined. */
async function create(
  config: TribeTypes.RoomConfig,
  isPrivate: boolean,
): Promise<{ status: "ok" | "failed" }> {
  return request("room_create", { config, isPrivate });
}

function toggleVisibility(): void {
  Socket.emit("room_toggle_visibility");
}

function updateNameOut(name: string): void {
  Socket.emit("room_update_name", { name });
}

function leave(): void {
  Socket.emit(`room_leave`);
}

function backToLobbyOut(): void {
  Socket.emit("room_back_to_lobby");
}

function raceForceFinish(callback: (data: { reason: string }) => void): void {
  Socket.on("room_race_force_finish", callback);
}

function joined(
  callback: (data: {
    room: TribeTypes.Room;
    /** the race under way, when joining mid-race */
    race?: TribeTypes.RaceSnapshot;
    /** an admin watching: not one of the room's users */
    isWatching?: true;
  }) => void,
): void {
  Socket.on("room_joined", callback);
}

function playerJoined(
  callback: (data: { user: TribeTypes.User }) => void,
): void {
  Socket.on("room_player_joined", callback);
}

function playerLeft(callback: (data: { userId: string }) => void): void {
  Socket.on("room_player_left", callback);
}

function left(callback: () => void): void {
  Socket.on("room_left", callback);
}

function visibilityChanged(
  callback: (data: { isPrivate: boolean }) => void,
): void {
  Socket.on("room_visibility_changed", callback);
}

function nameChanged(callback: (data: { name: string }) => void): void {
  Socket.on("room_name_changed", callback);
}

function userIsReady(callback: (data: { userId: string }) => void): void {
  Socket.on("room_user_is_ready", callback);
}

function userSpectatingUpdate(
  callback: (data: { userId: string; isSpectating: boolean }) => void,
): void {
  Socket.on("room_user_spectating_update", callback);
}

function leaderChanged(callback: (data: { userId: string }) => void): void {
  Socket.on("room_leader_changed", callback);
}

function chattingChanged(
  callback: (data: { userId: string; isChatting: boolean }) => void,
): void {
  Socket.on("room_chatting_changed", callback);
}

function chatMessage(
  callback: (data: {
    message: string;
    from?: TribeTypes.User;
    isSystem: boolean;
    isAdmin?: true;
  }) => void,
): void {
  Socket.on("room_chat_message", callback);
}

function quickChat(callback: (data: TribeTypes.QuickChatIn) => void): void {
  Socket.on("room_quick_chat", callback);
}

function configChanged(
  callback: (
    data: { config: TribeTypes.RoomConfig },
    // none when watching: the server needs no answer
    callback?: (response: boolean) => void,
  ) => void,
): void {
  Socket.on("room_config_changed", callback);
}

function tribeModeChanged(
  callback: (data: { tribeMode: TribeTypes.TribeMode }) => void,
): void {
  Socket.on("room_tribe_mode_changed", callback);
}

function matchStarted(callback: (data: { members: string[] }) => void): void {
  Socket.on("room_match_started", callback);
}

function matchEnded(
  callback: (data: {
    winners: string[];
    // the match ended without a winner
    cancelled?: { reason: string };
  }) => void,
): void {
  Socket.on("room_match_ended", callback);
}

function initRace(callback: (data: { seed: number }) => void): void {
  Socket.on("room_init_race", callback);
}

/** A locked matchmaking room dropped below 2 players: back to waiting. */
function matchmakingUnlocked(callback: (data: { time: number }) => void): void {
  Socket.on("room_matchmaking_unlocked", callback);
}

function stateChanged(
  callback: (data: { state: TribeTypes.RoomState }) => void,
): void {
  Socket.on("room_state_changed", callback);
}

function countdown(callback: (data: { time: number }) => void): void {
  Socket.on("room_countdown", callback);
}

/** Infinite race: the last racer still typing ends their test. */
function finishTest(callback: () => void): void {
  Socket.on("room_finish_test", callback);
}

function usersUpdate(
  callback: (data: Record<string, TribeTypes.User>) => void,
): void {
  Socket.on("room_users_update", callback);
}

function raceStarted(callback: (data: TribeTypes.RaceTiming) => void): void {
  Socket.on("room_race_started", callback);
}

function raceTick(callback: (data: TribeTypes.RaceTickIn) => void): void {
  Socket.on("room_race_tick", callback);
}

function userResult(
  callback: (data: {
    userId: string;
    result: TribeTypes.Result | undefined;
  }) => void,
): void {
  Socket.on("room_user_result", callback);
}

function finishTimerCountdown(
  callback: (data: { time: number }) => void,
): void {
  Socket.on("room_finishTimer_countdown", callback);
}

function readyTimerCountdown(callback: (data: { time: number }) => void): void {
  Socket.on("room_readyTimer_countdown", callback);
}

function readyTimerOver(callback: () => void): void {
  Socket.on("room_readyTimer_over", callback);
}

function backToLobby(callback: () => void): void {
  Socket.on("room_back_to_lobby", callback);
}

function finalPositions(
  callback: (data: TribeTypes.FinalPositionsData) => void,
): void {
  Socket.on("room_final_positions", callback);
}

export default {
  in: {
    joined,
    playerJoined,
    playerLeft,
    left,
    visibilityChanged,
    nameChanged,
    userIsReady,
    userSpectatingUpdate,
    leaderChanged,
    chattingChanged,
    chatMessage,
    quickChat,
    configChanged,
    tribeModeChanged,
    matchStarted,
    matchEnded,
    initRace,
    matchmakingUnlocked,
    stateChanged,
    countdown,
    finishTest,
    usersUpdate,
    raceStarted,
    raceTick,
    userResult,
    finishTimerCountdown,
    readyTimerCountdown,
    readyTimerOver,
    backToLobby,
    finalPositions,
    raceForceFinish,
  },
  out: {
    getPublicRooms,
    join,
    watch,
    init,
    readyUpdate,
    initRace: initRaceOut,
    banUser,
    giveLeader,
    raceTick: raceTickOut,
    spectatingUpdate,
    leave,
    backToLobby: backToLobbyOut,
    chattingUpdate,
    chatMessage: chatMessageOut,
    quickChat: quickChatOut,
    updateConfig,
    updateTribeMode,
    result,
    create,
    toggleVisibility,
    updateName: updateNameOut,
  },
};
