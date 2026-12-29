import { z } from "zod";

import { batch, createEffect, createRoot, createSignal, on } from "solid-js";

import { setConfig } from "../config/setters";
import { holdOwnConfig } from "../config/persistence";
import { getTestSettings } from "../test/engine/test-settings";
import { getUserData } from "../queries/user";
import { getTribeTicket } from "./tribe-ticket";
import { clearReconnectToken, setReconnectToken } from "./reconnect-token";
import { getRoutePage } from "../states/router";
import {
  showErrorNotification,
  showNoticeNotification,
  showSuccessNotification,
} from "../states/notifications";
import { hideSimpleModal, showSimpleModal } from "../states/simple-modal";
import { tryCatch } from "@monkeytype/util/trycatch";
import { getActiveWordIndex, isTestActive } from "../test/engine/state";
import {
  addUser,
  canGetReady,
  clearChatMessages,
  clearReadyFlags,
  clearTribeCarets,
  endMatch,
  getClientState,
  getMatchStatus,
  getRaceCountdown,
  getResultsTimer,
  getRoom,
  getSelf,
  getUserIdByKey,
  initTribeCarets,
  isInARoom,
  isMatchInProgress,
  isMatchmakingPractice,
  isMatchmakingRoom,
  isPracticeShown,
  setPracticeShown,
  isMatchmakingSpectating,
  isMatchmakingWaiting,
  isRaceParticipant,
  isWatchingRoom,
  removeTribeCaret,
  removeUser,
  resetUsersForRace,
  setChatInput,
  setClientState,
  setFinalPositions,
  setIsConfigSyncing,
  setIsJoiningRoom,
  setLeader,
  setMatchmakingJoinedAt,
  setMatchmakingLocked,
  setMatchmakingQueues,
  setNextRaceCountdown,
  setPreloader,
  setQueue,
  isWaitingInQueue,
  setRaceCountdown,
  setResultsTimer,
  setRoom,
  setRoomConfig,
  setRoomIsPrivate,
  setRoomMinMax,
  setRoomName,
  setRoomSeed,
  setRoomState,
  setIsReadyRequested,
  setRoomTribeMode,
  setSocketId,
  setTribeCaretError,
  flashTribeCaretMistake,
  setUserProgress,
  setUserResult,
  startRaceData,
  startMatch,
  updateUser,
} from "../states/tribe";
import { buildEventLog, getCurrentInput } from "../test/engine/events/data";
import { startSending, stopSending } from "./progress-sender";
import { describeConnectError, describeDisconnect } from "./connection-errors";
import { releaseTabLock, takeTabLock } from "./tab-lock";
import { syncClock } from "./tribe-clock";
import { addPositions, clearPositions, startRace } from "./tribe-positions";
import {
  getLiveCachedAccuracy,
  getLiveCachedTestDurationMs,
  getLiveCachedTestSeconds,
} from "../test/engine/events/live-cache";
import { getChars, getKeypressesPerSecond } from "@monkeytype/event-log/stats";
import * as TestWords from "../test/engine/test-words";
import { fail, finish, startTest } from "../test/test-logic";
import { isDevEnvironment } from "../utils/env";
import { escapeHTML, escapeRegExp } from "../utils/misc";
import { calculateWpm, roundTo2 } from "@monkeytype/util/numbers";
import * as Random from "../utils/random";
import { getTribeMode } from "../utils/tribe";
import { hasGoodResult } from "./race-status";
import { getResultSounds } from "./result-sounds";
import { navigateTribe, openRaceTest } from "./navigate";
import * as TribeAutoJoin from "./tribe-auto-join";
import { receiveMessage, resetChatting } from "./tribe-chat";
import {
  clearQuickChats,
  onQuickChatKeydown,
  showQuickChat,
} from "./quick-chat";
import { startSpectating, stopSpectating } from "./spectator-words";
import {
  apply as applyTribeConfig,
  getTribeConfig,
  isConfigInfinite,
} from "./tribe-config";
import "./own-settings";
import TribeSocket from "./tribe-socket";
import { RequestDisconnectedError } from "./tribe-socket/request";
import * as TribeSound from "./tribe-sound";
import * as TribeTypes from "./types";

export const expectedVersion = isDevEnvironment() ? "dev" : "26.12.31";

// after the race's sound, mostly faded by then
const extraResultSoundDelayMs = 800;

const roomCodeRegex = /^[0-9a-fA-F]{6}$/;
const roomCodeMessage =
  "Room code must be 6 characters long and contain only hexadecimal characters (0-9, a-f)";

function updateClientState(state: TribeTypes.ClientState): void {
  setClientState(state);
}

/**
 * A state change arrives both as its own event (init race, race started)
 * and as room_state_changed: applies it once.
 */
function enterRoomState(state: TribeTypes.RoomState): void {
  if (getRoom()?.state === state) return;
  updateRoomState(state);
}

function updateRoomState(state: TribeTypes.RoomState): void {
  if (!isInARoom()) return;
  setRoomState(state);

  if (state === TribeTypes.ROOM_STATE.LOBBY) {
    // a matchmaking room has no lobby: its result stays until the user leaves
    if (!isMatchmakingRoom()) void navigateTribe("/tribe");
  } else if (state === TribeTypes.ROOM_STATE.RACE_INIT) {
    const self = getSelf();
    if (self && (self.isReady || self.isLeader)) {
      showSuccessNotification("Race is starting...", {
        customTitle: "Tribe",
      });
    }
  } else if (state === TribeTypes.ROOM_STATE.RACE_COUNTDOWN) {
    resetUsersForRace();
  } else if (state === TribeTypes.ROOM_STATE.RACE_ONGOING) {
    clearReadyFlags();
  } else if (state === TribeTypes.ROOM_STATE.RACE_ONE_FINISHED) {
    setResultsTimer({
      label: "Time left for everyone to finish",
      value: undefined,
    });
  } else if (state === TribeTypes.ROOM_STATE.RACE_AWAITING_RESULTS) {
    // the time left to finish no longer counts
    setResultsTimer({ ...getResultsTimer(), value: undefined });
  } else if (state === TribeTypes.ROOM_STATE.SHOWING_RESULTS) {
    setResultsTimer({
      label: "Time left for everyone to get ready",
      value: undefined,
    });
  }
}

export async function init(): Promise<void> {
  if (getTribeMode() === "disabled") return;

  // the tribe page opens once the user data is in (the userData route)
  setPreloader({
    icon: "fa-circle-notch",
    spin: true,
    text: "Connecting to Tribe",
    subtext: "Please wait...",
    showReconnectButton: false,
  });

  if (getUserData()?.banned === true) {
    setPreloader({
      icon: "fa-ban",
      spin: false,
      text: "Your account is banned",
      subtext: "Banned accounts can't play Tribe.",
      showReconnectButton: false,
    });
    return;
  }

  // signed in: the ticket carries the account's name and avatar, else the
  // server names the player a guest
  TribeSocket.setTicket(getTribeTicket);

  setTimeout(() => {
    void connectIfOnlyTab();
  }, 500);
}

async function connectIfOnlyTab(): Promise<void> {
  // dev: one browser often plays several players, in tabs
  if (!isDevEnvironment() && !(await takeTabLock())) {
    setPreloader({
      icon: "fa-times",
      spin: false,
      text: "Tribe is open in another tab",
      subtext: "Close it, then reconnect here.",
      showReconnectButton: true,
    });
    return;
  }
  TribeSocket.connect();
}

// clears everything tied to the current room
/** Out of the room (left or disconnected): its chat, timers and race. */
function reset(): void {
  clearTribeCarets();
  stopSpectating();
  stopSending();
  clearPositions();
  clearChatMessages();
  resetChatting();
  clearQuickChats();
  setChatInput("");
  setRaceCountdown(undefined);
  setResultsTimer({ ...getResultsTimer(), value: undefined });
  setNextRaceCountdown(undefined);
  setIsConfigSyncing(false);
  setIsReadyRequested(false);
}

// runs once the admission queue lets this connection in
let onAdmitted: (() => void) | undefined;

/** Runs `callback` now, or once the admission queue lets us in. */
function whenAdmitted(callback: () => void): void {
  if (isWaitingInQueue()) {
    onAdmitted = callback;
  } else {
    callback();
  }
}

function onDisconnected(text: string, subtext: string): void {
  releaseTabLock();
  setSocketId(undefined);
  setQueue(undefined);
  onAdmitted = undefined;
  // the result stays: its tribe parts go with the room
  setRoom(undefined, { freeze: false });
  updateClientState(TribeTypes.CLIENT_STATE.DISCONNECTED);
  setIsJoiningRoom(false);
  setIsMatchmakingJoining(false);
  setIsCreatingRoom(false);
  setPreloader({
    icon: "fa-times",
    spin: false,
    text,
    subtext,
    showReconnectButton: true,
  });
  reset();
}

/**
 * A request the client can't go on without got no answer: disconnects. The
 * server may have handled it (eg. put us in a room), this way both sides
 * agree we're out.
 */
function onRequestFailed(error: unknown): void {
  setIsMatchmakingJoining(false);
  setIsCreatingRoom(false);
  // the disconnect itself was already handled
  if (error instanceof RequestDisconnectedError) return;
  console.error(error);
  TribeSocket.disconnect();
  const text = "The tribe server didn't respond";
  if (getRoutePage() !== "tribe") {
    showErrorNotification(text, { customTitle: "Tribe", important: true });
  }
  onDisconnected(text, "Reconnect to try again.");
}

async function onRoomJoined(
  room: TribeTypes.Room,
  race?: TribeTypes.RaceSnapshot,
  isWatching = false,
): Promise<void> {
  setIsJoiningRoom(false);
  setRoom(room, { isWatching });
  updateClientState(TribeTypes.CLIENT_STATE.IN_ROOM);
  updateRoomState(room.state);
  // the race's words come from the room's config
  await applyTribeConfig(room.config);
  TribeSound.play("join");
  // the url links to the room
  if (getRoutePage() === "tribe") {
    void navigateTribe("/tribe", { replace: true });
  }
  if (race !== undefined) await spectateRaceUnderWay(race);
}

/**
 * Joined mid-race: spectates it as a lobby spectator would have from its
 * start. Before it started, room_race_started still comes.
 */
async function spectateRaceUnderWay(
  race: TribeTypes.RaceSnapshot,
): Promise<void> {
  if (getSelf()?.isTyping === true) return;
  startRaceData();
  await beginRace(race.seed);
  if (race.timing === undefined) return;
  startRace(race.timing);
  addPositions(
    Object.entries(race.positions).map(
      ([userId, position]): TribeTypes.PlayerPosition => [userId, ...position],
    ),
  );
}

export function joinRoom(roomId: string, fromBrowser = false): void {
  if (!roomCodeRegex.test(roomId)) {
    showNoticeNotification("Incorrect room code format");
    onJoinRefused();
    return;
  }

  void TribeSocket.out.room.join(roomId, fromBrowser).then((response) => {
    // joined: the room came as room_joined, with its race
    if (response.room === undefined) onJoinRefused();
  }, onRequestFailed);
}

// the room to watch once connected
let pendingWatch: string | undefined;

/**
 * The admin page's watch button: opens the tribe page, connects and shows the
 * room, without joining it.
 */
export function watchRoom(roomId: string): void {
  if (isInARoom()) {
    showNoticeNotification("Leave your room to watch another");
    return;
  }
  pendingWatch = roomId;
  if (getClientState() === TribeTypes.CLIENT_STATE.CONNECTED) {
    startPendingWatch();
  }
  void navigateTribe("/tribe");
}

function startPendingWatch(): void {
  const roomId = pendingWatch;
  pendingWatch = undefined;
  if (roomId === undefined) return;
  setIsJoiningRoom(true);
  setPreloader({
    text: `Opening room ${roomId}`,
    subtext: "Please wait...",
  });
  whenAdmitted(() => {
    void requestWatch(roomId);
  });
}

async function requestWatch(roomId: string): Promise<void> {
  // only admins ever load it
  const { data: ticket, error } = await tryCatch(
    import("./tribe-admin").then(async (it) => it.getAdminTicket()),
  );
  if (error !== null) {
    showErrorNotification(error.message, { customTitle: "Tribe" });
    onJoinRefused();
    return;
  }
  void TribeSocket.out.room.watch(roomId, ticket).then((response) => {
    if (response.status !== "ok") onJoinRefused();
  }, onRequestFailed);
}

/** Back to the menu, without the room in the url. */
function onJoinRefused(): void {
  setIsJoiningRoom(false);
  if (getRoutePage() === "tribe") {
    void navigateTribe("/tribe", { replace: true });
  }
}

const [isCreatingRoom, setIsCreatingRoom] = createSignal(false);
export { isCreatingRoom };

/** Creates a room; it comes as room_joined. A notice says why if refused. */
export function createRoom(isPrivate: boolean): void {
  if (isCreatingRoom()) return;
  setIsCreatingRoom(true);
  void TribeSocket.out.room
    .create(getTribeConfig(), isPrivate)
    .then(() => setIsCreatingRoom(false), onRequestFailed);
}

const [isMatchmakingJoining, setIsMatchmakingJoining] = createSignal(false);
export { isMatchmakingJoining };

/**
 * Joins a matchmaking room of the queue (the server picks or creates it),
 * from the menu or the last result of a matchmaking match (queue again: the
 * server takes the user out of that room first). The room is in its race
 * countdown: straight to the test page, practicing until the room locks.
 */
export function joinMatchmaking(queue: number): void {
  if (isMatchmakingJoining()) return;
  setIsMatchmakingJoining(true);
  void TribeSocket.out.matchmaking.join(queue).then(async (response) => {
    const { room, seed, countdown } = response;
    if (room === undefined) {
      setIsMatchmakingJoining(false);
      return;
    }
    setRoom(room);
    setMatchmakingJoinedAt(performance.now());
    updateClientState(TribeTypes.CLIENT_STATE.IN_ROOM);
    updateRoomState(room.state);
    TribeSound.play("join");
    if (countdown !== undefined) showCountdown(countdown);
    await applyTribeConfig(room.config);
    setIsMatchmakingJoining(false);
    // disconnected or left meanwhile
    if (getRoom()?.id !== room.id) return;
    if (seed === undefined) {
      startPractice();
    } else {
      // joined a room that already has its race words
      setMatchmakingLocked(true);
      void beginRace(seed);
    }
  }, onRequestFailed);
}

function countUsers(room: TribeTypes.Room): number {
  return Object.keys(room.users).length;
}

/**
 * A waiting matchmaking room's practice: the test page runs tests of the
 * queue's settings, not raced, until the room locks.
 */
function startPractice(): void {
  stopSending();
  clearPositions();
  clearTribeCarets();
  void openRaceTest();
}

/** Joins the room whose code is on the clipboard. */
async function pasteAndJoin(): Promise<void> {
  const { data, error } = await tryCatch(navigator.clipboard.readText());
  if (error !== null) {
    showNoticeNotification("Could not read the clipboard");
    return;
  }
  const code = data.trim();
  if (!roomCodeRegex.test(code)) {
    showNoticeNotification(roomCodeMessage);
    return;
  }
  hideSimpleModal();
  joinRoom(code);
}

export function showEnterRoomCodeModal(): void {
  showSimpleModal({
    title: "Enter room code",
    buttonText: "join",
    iconButton: {
      icon: "fa-paste",
      label: "paste and join",
      onClick: () => void pasteAndJoin(),
    },
    schema: z.object({
      code: z.string().regex(roomCodeRegex, { message: roomCodeMessage }),
    }),
    inputs: {
      code: {
        type: "text",
        placeholder: "room code",
        initVal: "",
        validation: {
          isValid: async (val: string) =>
            roomCodeRegex.test(val) ? true : roomCodeMessage,
          debounceDelay: 0,
        },
      },
    },
    execFn: async ({ code }) => {
      joinRoom(code);
      return {
        status: "success",
        showNotification: false,
      };
    },
  });
}

export function initRace(): void {
  const users = Object.values(getRoom()?.users ?? {});
  const everyoneReady = users.every(
    (user) =>
      user.isLeader === true ||
      user.isSpectating === true ||
      user.isReady === true,
  );
  const anyoneRacing = users.some(
    (user) =>
      (user.isLeader === true || user.isReady === true) &&
      user.isSpectating !== true,
  );
  // nobody to start without: the server says why it can't start
  if (everyoneReady || !anyoneRacing) {
    TribeSocket.out.room.init();
    return;
  }
  showSimpleModal({
    title: "Are you sure?",
    buttonText: "Start",
    text: "Not everyone is ready. Do you want to start the test without them?",
    execFn: async () => {
      TribeSocket.out.room.init();
      return {
        status: "success",
        showNotification: false,
      };
    },
  });
}

/**
 * Leaves the room. Racing updates stop now: one arriving after the server
 * removed us is an event from a user without a room, which disconnects.
 */
export function leaveRoom(): void {
  stopSending();
  TribeSocket.out.room.leave();
}

/** Readies up, unless a match is in progress: its members race on their own. */
export function readyUp(): void {
  if (isMatchInProgress()) {
    showNoticeNotification(
      "A match is in progress: you can ready up once it ends",
    );
    return;
  }
  TribeSocket.out.room.readyUpdate();
}

async function connect(): Promise<void> {
  TribeSound.load();
  setSocketId(TribeSocket.getId());
  const { data: versionCheck, error: versionCheckError } = await tryCatch(
    TribeSocket.out.system.versionCheck(expectedVersion),
  );
  if (versionCheckError) {
    onRequestFailed(versionCheckError);
    return;
  }

  if (versionCheck.status !== "ok") {
    TribeSocket.disconnect();
    setPreloader({
      icon: "fa-exclamation-triangle",
      spin: false,
      text: `Version mismatch.\nTry refreshing or clearing cache.\n\nClient version: ${expectedVersion}\nServer version: ${versionCheck.version}`,
      subtext: "",
      showReconnectButton: false,
    });
    return;
  }
  const { error: clockError } = await tryCatch(syncClock());
  if (clockError) {
    onRequestFailed(clockError);
    return;
  }
  void TribeSocket.out.matchmaking.queues().then(
    (response) => setMatchmakingQueues(response.queues),
    // the menu works without them
    (error: unknown) => console.error(error),
  );

  // from here on the user's own settings are saved, not Tribe's
  holdOwnConfig();
  setConfig("timerStyle", "mini", {
    nosave: true,
  });
  const autoJoinCode = TribeAutoJoin.getAutoJoin();
  TribeAutoJoin.clearAutoJoin();
  if (pendingWatch !== undefined) startPendingWatch();
  else if (autoJoinCode !== undefined) joinRoomFromUrl(autoJoinCode);
  updateClientState(TribeTypes.CLIENT_STATE.CONNECTED);
  void TribeSound.playConnected();
}

function joinRoomFromUrl(code: string): void {
  setIsJoiningRoom(true);
  setPreloader({
    text: `Joining room ${code}`,
    subtext: "Please wait...",
  });
  // the server drops joins from players waiting in line
  whenAdmitted(() => {
    setTimeout(() => {
      if ((code === "dev" || code === "claude") && isDevEnvironment()) {
        void TribeSocket.out.dev?.room(code);
      } else {
        joinRoom(code);
      }
    }, 500);
  });
}

/**
 * A room's address was opened: joins it now if connected, else once connected.
 * In a room already, it's ignored.
 */
export function openRoomUrl(code: string): void {
  if (isInARoom()) return;
  if (getClientState() === TribeTypes.CLIENT_STATE.CONNECTED) {
    joinRoomFromUrl(code);
  } else {
    TribeAutoJoin.setAutoJoin(code);
  }
}

// progress of the local user, sent with every progress update
function buildProgress(
  room: TribeTypes.Room,
  now: number,
): TribeTypes.UserProgressOut {
  const eventLog = buildEventLog();
  const chars = getChars(eventLog, true);
  const seconds = getLiveCachedTestDurationMs(now) / 1000;
  const inputLen = getCurrentInput().length;

  let progress = 0;
  if (isConfigInfinite(room.config)) {
    progress = 0;
  } else if (getTestSettings().mode === "time") {
    progress =
      100 -
      ((getLiveCachedTestSeconds(now) + 1) / getTestSettings().time) * 100;
  } else {
    const currentWordLen =
      TestWords.words.getCurrent()?.textWithCommit.length ?? 0;
    const localWordProgress = Math.round((inputLen / currentWordLen) * 100);
    const globalWordProgress = Math.round(
      localWordProgress * (1 / TestWords.words.length),
    );
    const outof =
      getTestSettings().mode === "words"
        ? getTestSettings().words
        : TestWords.words.length;
    const wordsProgress = Math.floor((getActiveWordIndex() / outof) * 100);
    progress = wordsProgress + globalWordProgress;
  }

  const keypresses = getKeypressesPerSecond(eventLog);

  return {
    wpm: Math.round(calculateWpm(chars.correctWord, seconds)),
    raw: Math.round(
      calculateWpm(chars.allCorrect + chars.extra + chars.incorrect, seconds),
    ),
    acc: roundTo2(getLiveCachedAccuracy() ?? 100),
    progress: roundTo2(progress),
    afk: keypresses[keypresses.length - 1] === 0,
  };
}

// system

TribeSocket.in.system.connect(() => {
  void connect();
});

TribeSocket.in.system.queue((data) => {
  // likely in another tab by now
  if (data.admitted && isWaitingInQueue()) TribeSound.play("join");
  setQueue(data);
  // each admission gives a new token; one moved back in line has none
  if (data.admitted) {
    setReconnectToken(data.reconnectToken);
  } else {
    clearReconnectToken();
  }
  if (data.admitted && onAdmitted !== undefined) {
    const callback = onAdmitted;
    onAdmitted = undefined;
    callback();
  }
});

TribeSocket.in.system.disconnect((reason, details) => {
  const roomId = getRoom()?.id;
  if (roomId !== undefined) {
    if (!isWatchingRoom()) {
      TribeAutoJoin.setAutoJoin(roomId);
    } else if (reason !== "io client disconnect") {
      // reconnecting goes on watching, and never joins
      pendingWatch = roomId;
    }
  }
  //@ts-expect-error tribe
  const description = details?.["description"] as string | undefined;
  console.error("Tribe disconnected", reason, description);
  const message = describeDisconnect(reason);
  // our own disconnect (eg. leaving the tribe page) is not an error
  if (reason !== "io client disconnect") TribeSound.play("disconnected");
  if (reason !== "io client disconnect" && getRoutePage() !== "tribe") {
    showErrorNotification(`Disconnected: ${message}`, {
      customTitle: "Tribe",
      important: true,
    });
  }
  onDisconnected("Disconnected", message);
});

TribeSocket.in.system.connectFailed((err) => {
  console.error(err);
  if (getRoutePage() !== "tribe") {
    showErrorNotification("Connection failed", {
      customTitle: "Tribe",
      important: true,
    });
  }
  onDisconnected("Connection failed", describeConnectError(err.message));
});

TribeSocket.in.system.connectError((err) => {
  console.error(err);
  if (getRoutePage() !== "tribe") {
    showErrorNotification("Connection error", {
      customTitle: "Tribe",
      important: true,
    });
  }
  onDisconnected("Connection error", describeConnectError(err.message));
});

TribeSocket.in.system.reconnect((attempt) => {
  showSuccessNotification(`Reconnecting successful. (${attempt})`, {
    customTitle: "Tribe",
  });
});

TribeSocket.in.system.reconnectAttempt((attempt) => {
  showNoticeNotification(`Reconnecting... (${attempt})`, {
    customTitle: "Tribe",
  });
});

TribeSocket.in.system.notification((data) => {
  if (data.playMentionSound) {
    TribeSound.play("chat_mention");
  }

  if (data.level === 1) {
    showSuccessNotification(data.message, { customTitle: "Tribe" });
  } else if ((data.level ?? 0) === 0) {
    showNoticeNotification(data.message, { customTitle: "Tribe" });
  } else if (data.level === -1) {
    showErrorNotification(data.message, {
      customTitle: "Tribe",
      important: true,
    });
  }
});

// room

// every join (room_join, dev_room, matchmaking) sends room_joined
TribeSocket.in.room.joined((data) => {
  if (data.isWatching === true) {
    void onRoomJoined(data.room, data.race, true);
    return;
  }
  if (data.room.type === "mm") {
    // joinMatchmaking's response brings the room with its race. Otherwise
    // the server moved us: our waiting room was left with just us, so we
    // joined another waiting room of the queue (same settings, no race
    // yet). The practice goes on; the countdown comes as room_countdown
    if (!isMatchmakingJoining() && isMatchmakingRoom()) {
      // setRoom would hide the practice, which goes on
      const practiceShown = isPracticeShown();
      setRoom(data.room);
      setPracticeShown(practiceShown);
      updateRoomState(data.room.state);
      if (countUsers(data.room) >= 2) TribeSound.play("join");
    }
    return;
  }
  void onRoomJoined(data.room, data.race);
});

TribeSocket.in.room.playerJoined((data) => {
  if (!isInARoom()) return;
  addUser(data.user);
  TribeSound.play("join");
});

TribeSocket.in.room.playerLeft((data) => {
  if (!isInARoom()) return;
  const wasMatchInProgress = isMatchInProgress();
  removeUser(data.userId);
  // a matchmaking match's last member left wins it (the server ends it)
  const members = getRoom()?.match?.members;
  if (
    isMatchmakingRoom() &&
    wasMatchInProgress &&
    members?.length === 1 &&
    members[0] === TribeSocket.getId()
  ) {
    showSuccessNotification("Everyone else left - you win!", {
      customTitle: "Tribe",
    });
    // the match's end follows, with the fanfare
  } else {
    TribeSound.play("leave");
  }
  removeTribeCaret(data.userId);
});

TribeSocket.in.room.left(() => {
  if (isWatchingRoom()) {
    showNoticeNotification("The room closed", { customTitle: "Tribe" });
    setRoom(undefined);
    updateClientState(TribeTypes.CLIENT_STATE.CONNECTED);
    reset();
    return;
  }
  setRoom(undefined);
  updateClientState(TribeTypes.CLIENT_STATE.CONNECTED);
  // queue again: the next matchmaking room's race follows
  if (!isMatchmakingJoining()) {
    // the url no longer links to the room. Left a matchmaking room by
    // navigating elsewhere: stays there
    const page = getRoutePage();
    if (page === "tribe" || page === "test") {
      void navigateTribe("/tribe", { replace: page === "tribe" });
    }
    TribeSound.play("leave");
  }
  reset();
});

TribeSocket.in.room.visibilityChanged((data) => {
  setRoomIsPrivate(data.isPrivate);
});

TribeSocket.in.room.nameChanged((data) => {
  setRoomName(data.name);
});

TribeSocket.in.room.userIsReady((data) => {
  updateUser(data.userId, { isReady: true });
  TribeSound.play("ready");
});

TribeSocket.in.room.userSpectatingUpdate((data) => {
  updateUser(data.userId, { isSpectating: data.isSpectating });
});

TribeSocket.in.room.leaderChanged((data) => {
  setLeader(data.userId);
  if (data.userId === TribeSocket.getId()) TribeSound.play("chat_mention");
});

TribeSocket.in.room.chattingChanged((data) => {
  updateUser(data.userId, { isChatting: data.isChatting });
});

TribeSocket.in.room.quickChat((data) => {
  showQuickChat(data);
});

document.addEventListener("keydown", onQuickChatKeydown);

TribeSocket.in.room.chatMessage((data) => {
  let message = data.message.trim();
  // the message is escaped by the server
  // mentions of the name the server gave this player in the room
  const selfName = getSelf()?.name;
  // whole words only: @bob isn't a mention in @bobby, ready isn't in already
  const mentions = [
    ...(selfName !== undefined && selfName !== ""
      ? [`&#64;${escapeRegExp(escapeHTML(selfName))}(?!\\w)`]
      : []),
    ...(data.from?.isLeader ? ["\\bready\\b", "&#64;everyone(?!\\w)"] : []),
  ];
  // global: every mention in the message is highlighted
  const mentionRegex =
    mentions.length > 0 ? new RegExp(mentions.join("|"), "gi") : undefined;
  if (data.isSystem) {
    TribeSound.playSystemChat();
  } else if (
    isWatchingRoom() ||
    (data.isAdmin !== true && data.from?.id === TribeSocket.getId())
  ) {
    TribeSound.play("chat");
  } else if (data.isAdmin === true) {
    // as loud as a mention
    if (getRoutePage() !== "tribe" && getRoutePage() !== "test") {
      showNoticeNotification(message, {
        durationMs: 5000,
        customTitle: "Admin",
        useInnerHtml: true,
      });
    }
    TribeSound.play("chat_mention");
  } else {
    const isReadyCall = /\bready\b/i.test(message);
    if (isReadyCall) setIsReadyRequested(true);
    if (mentionRegex !== undefined && message.search(mentionRegex) !== -1) {
      if (getRoutePage() !== "tribe" && getRoutePage() !== "test") {
        showNoticeNotification(message, {
          durationMs: 3000,
          customTitle: "Mention",
          customIcon: "at",
          useInnerHtml: true,
        });
      }
      TribeSound.play("chat_mention");
      message = message.replace(
        mentionRegex,
        "<span class='mention'>$&</span>",
      );
    } else {
      // asked to get ready: their ready button pulses
      TribeSound.play(isReadyCall && canGetReady() ? "chat_mention" : "chat");
    }
  }

  void receiveMessage(
    data.isSystem,
    data.from?.id,
    message,
    data.isAdmin === true,
  );
});

TribeSocket.in.room.configChanged(async (data, callback) => {
  if (!isInARoom()) return;
  setRoomConfig(data.config);
  await applyTribeConfig(data.config);
  setIsConfigSyncing(false);
  callback?.(true);
});

TribeSocket.in.room.tribeModeChanged((data) => {
  setRoomTribeMode(data.tribeMode);
});

TribeSocket.in.room.matchStarted((data) => {
  startMatch(data.members);
});

TribeSocket.in.room.matchEnded((data) => {
  const state = getRoom()?.state;
  endMatch(data.winners, data.cancelled?.reason);
  const selfId = TribeSocket.getId();
  if (selfId !== undefined && data.winners.includes(selfId)) {
    TribeSound.play("match_win");
  }
  // a matchmaking match ended before its next race (the last member left):
  // no result to show, out of the room
  if (
    isMatchmakingRoom() &&
    !isWatchingRoom() &&
    (state === TribeTypes.ROOM_STATE.RACE_INIT ||
      state === TribeTypes.ROOM_STATE.RACE_COUNTDOWN)
  ) {
    leaveRoom();
  }
});

TribeSocket.in.room.usersUpdate((data) => {
  for (const [userId, user] of Object.entries(data)) {
    updateUser(userId, {
      isTyping: user.isTyping,
      isSpectating: user.isSpectating,
      isReady: user.isReady,
      isChatting: user.isChatting,
      // the last member left between races: their wins become firstTo
      wins: user.wins,
      health: user.health,
    });
  }
});

TribeSocket.in.room.stateChanged((data) => {
  enterRoomState(data.state);
});

// race

TribeSocket.in.room.initRace((data) => {
  // a waiting matchmaking room locked: its race replaces the practice, the
  // countdown carries on
  if (isMatchmakingWaiting()) {
    setMatchmakingLocked(true);
  } else {
    enterRoomState(TribeTypes.ROOM_STATE.RACE_INIT);
  }
  TribeSound.play("start");
  void beginRace(data.seed);
});

// a locked matchmaking room dropped below 2 players: back to practice
TribeSocket.in.room.matchmakingUnlocked((data) => {
  if (!isMatchmakingRoom()) return;
  setMatchmakingLocked(false);
  TribeSound.play("matchmaking_lost");
  showCountdown(data.time);
  if (isWatchingRoom()) {
    stopSpectating();
    clearPositions();
    clearTribeCarets();
    return;
  }
  startPractice();
});

/**
 * The race is initialised: its test opens, or spectating starts, from the
 * room's config (applied again: a player's config may have drifted from it).
 */
async function beginRace(seed: number): Promise<void> {
  setIsReadyRequested(false);
  setRoomSeed(seed);
  stopSending();
  clearPositions();
  // the clock drifts over a long session
  // no answer: the last offset stays
  void syncClock().catch((error: unknown) => console.error(error));
  const room = getRoom();
  if (room !== undefined) await applyTribeConfig(room.config);
  // left or another race began meanwhile
  if (getRoom()?.seed !== seed) return;
  if (!getSelf()?.isTyping) {
    // spectating from the lobby
    if (getRoutePage() !== "tribe") {
      void navigateTribe("/tribe");
    }
    startSpectating(seed);
    initTribeCarets();
    return;
  }
  stopSpectating();
  Random.setSeed(getRoom()?.seed.toString() ?? "");
  void openRaceTest();
  // joinMatchmaking shows the countdown it joined at
  if (getRaceCountdown() === undefined) setRaceCountdown("");
  initTribeCarets();
}

// infinite race: everyone else is out, the server ends the last one's test
TribeSocket.in.room.finishTest(() => {
  if (isTestActive()) finish();
});

TribeSocket.in.room.countdown((data) => {
  showCountdown(data.time);
  if (data.time <= 3) {
    TribeSound.play("cd");
  } else if (isMatchmakingPractice()) {
    // only while the room fills: silent once the race's test is initialised
    TribeSound.play("timer_tick");
  }
});

/**
 * The race countdown, next to the live stats (and a matchmaking room's long
 * first one in its header).
 */
function showCountdown(time: number): void {
  setRaceCountdown(time.toString());
}

TribeSocket.in.room.raceStarted((timing) => {
  enterRoomState(TribeTypes.ROOM_STATE.RACE_ONGOING);
  startRace(timing);
  // spectators saw the countdown too
  setRaceCountdown(undefined);
  TribeSound.play("cd_go");
  if (!getSelf()?.isTyping) return;
  startSending(timing, () => {
    const room = getRoom();
    return room === undefined
      ? undefined
      : buildProgress(room, performance.now());
  });
  setTimeout(() => {
    if (!isTestActive()) {
      startTest(performance.now());
    }
  }, 500);
});

TribeSocket.in.room.raceTick((data) => {
  const room = getRoom();
  if (!room) return;

  const positions: TribeTypes.PlayerPosition[] = [];
  // the bars follow the stats
  batch(() => {
    if (data.room !== undefined) setRoomMinMax(data.room);
    for (const [key, update] of Object.entries(data.users)) {
      const userId = getUserIdByKey(key);
      // left the room
      if (userId === undefined) continue;
      if (update.p !== undefined) positions.push([userId, ...update.p]);
      if (update.e === true) flashTribeCaretMistake(userId);
      if (update.s === undefined) continue;
      if (room.users[userId]?.isFinished !== false) continue;
      setUserProgress(userId, update.s);
    }
  });
  // the carets follow the positions (Words)
  if (positions.length > 0) addPositions(positions);
});

TribeSocket.in.room.userResult((data) => {
  const room = getRoom();
  if (room?.users[data.userId] === undefined) return;
  setUserResult(data.userId, data.result);
  if (data.userId !== TribeSocket.getId()) TribeSound.play("player_finish");

  const user = getRoom()?.users[data.userId];
  if (user !== undefined && hasGoodResult(user)) {
    removeTribeCaret(data.userId);
  } else {
    const resolve = data.result?.resolve;
    if (resolve === undefined || ("failed" in resolve && resolve.failed)) {
      setTribeCaretError(data.userId, true);
    }
    if (resolve === undefined || ("valid" in resolve && !resolve.valid)) {
      removeTribeCaret(data.userId);
    }
  }
  // no clear when the test is done: the carets fade out with the test, then
  // the result hides them; the next race replaces them (initTribeCarets)
});

TribeSocket.in.room.finishTimerCountdown((data) => {
  // its first tick, a second in: not when everyone finishes together (timed
  // tests)
  const isFirstTick = getResultsTimer().value === undefined;
  TribeSound.play(isFirstTick ? "finish_timer" : "timer_tick");
  updateTimer(data.time.toString());
});

TribeSocket.in.room.readyTimerCountdown((data) => {
  TribeSound.play("timer_tick");
  // during a match the ready timer counts down to the next race
  if (isMatchInProgress()) {
    setNextRaceCountdown(data.time.toString());
    return;
  }
  updateTimer(data.time.toString());
});

function updateTimer(value: string): void {
  setResultsTimer({ ...getResultsTimer(), value });
}

TribeSocket.in.room.raceForceFinish((data) => {
  if (!isTestActive()) return;
  // everyone else left a matchmaking match: the result stands, not failed
  if (data.reason === "last player standing") {
    finish();
    return;
  }
  fail(data.reason);
});

TribeSocket.in.room.readyTimerOver(() => {
  setResultsTimer({ ...getResultsTimer(), value: undefined });
  setNextRaceCountdown(undefined);
});

TribeSocket.in.room.finalPositions((data) => {
  if (!isInARoom()) return;
  const isMatch = getRoom()?.match !== undefined;
  const matchPointBefore = getMatchStatus()?.matchPoint ?? [];
  setFinalPositions(data);

  const selfId = TribeSocket.getId();
  if (selfId !== undefined && data.eliminated.includes(selfId)) {
    showNoticeNotification(
      data.matchOver
        ? "You have been eliminated"
        : "You have been eliminated: you can spectate until the match ends",
      { customTitle: "Tribe" },
    );
  }

  const { race, extra } = getResultSounds(data, {
    selfId,
    isRacer: isRaceParticipant(selfId),
    isMatch,
    isNewMatchPoint: (getMatchStatus()?.matchPoint ?? []).some(
      (id) => !matchPointBefore.includes(id),
    ),
  });
  if (race !== undefined) TribeSound.play(race);
  if (extra !== undefined) {
    const roomId = getRoom()?.id;
    setTimeout(() => {
      // left meanwhile
      if (getRoom()?.id === roomId) TribeSound.play(extra);
    }, extraResultSoundDelayMs);
  }
});

window.addEventListener("beforeunload", () => {
  if (getClientState() !== TribeTypes.CLIENT_STATE.DISCONNECTED) {
    TribeSocket.disconnect();
  }
});

// a matchmaking room lasts while its race test (or result) is open, or, for
// a member eliminated mid-match, the tribe page spectating it: leaving those
// leaves the room. The router lets that through only while the room waits
// for players or once its match is over
createRoot(() => {
  createEffect(
    on(
      getRoutePage,
      (page, previous) => {
        if (!isMatchmakingRoom() || page === "test") return;
        // the tribe page ends that
        if (isWatchingRoom()) return;
        if (previous !== "test" && previous !== "tribe") return;
        if (page === "tribe" && isMatchmakingSpectating()) return;
        leaveRoom();
      },
      { defer: true },
    ),
  );
});
