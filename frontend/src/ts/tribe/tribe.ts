import { z } from "zod";

import { setConfig } from "../config/setters";
import { Config } from "../config/store";
import * as DB from "../db";
import { navigationEvent } from "../events/navigation";
import { timerEvent } from "../events/timer";
import { authPromise } from "../firebase";
import { getActivePage } from "../states/core";
import {
  showErrorNotification,
  showNoticeNotification,
  showSuccessNotification,
} from "../states/notifications";
import { showSimpleModal } from "../states/simple-modal";
import {
  getActiveWordIndex,
  getResultVisible,
  isTestActive,
} from "../states/test";
import {
  addUser,
  clearChatMessages,
  clearReadyFlags,
  getAutoReady,
  getClientState,
  getResultsTimer,
  getRoom,
  getSelf,
  isInARoom,
  isRaceActive,
  removeUser,
  resetUsersForRace,
  setAutoReady,
  setChatInput,
  setClientState,
  setFinalPositions,
  setIsConfigSyncing,
  setIsJoiningRoom,
  setLeader,
  setPreloader,
  setRaceCountdown,
  setResultsTimer,
  setRoom,
  setRoomConfig,
  setRoomIsPrivate,
  setRoomMinMax,
  setRoomName,
  setRoomSeed,
  setRoomState,
  setSocketId,
  setTestCountdown,
  setUserProgress,
  setUserResult,
  updateUser,
} from "../states/tribe";
import { buildEventLog, getCurrentInput } from "../test/events/data";
import {
  getLiveCachedAccuracy,
  getLiveCachedTestDurationMs,
  getLiveCachedTestSeconds,
} from "../test/events/live-cache";
import { getChars, getKeypressesPerSecond } from "../test/events/stats";
import * as TestWords from "../test/test-words";
import { qs } from "../utils/dom";
import { isDevEnvironment } from "../utils/env";
import { escapeHTML, escapeRegExp } from "../utils/misc";
import { calculateWpm } from "../utils/numbers";
import * as Random from "../utils/random";
import { getTribeMode } from "../utils/tribe";
import { hasGoodResult } from "./race-status";
import * as TribeAutoJoin from "./tribe-auto-join";
import * as TribeCarets from "./tribe-carets";
import { receiveMessage } from "./tribe-chat";
import { apply as applyTribeConfig, isConfigInfinite } from "./tribe-config";
import TribeSocket from "./tribe-socket";
import * as TribeSound from "./tribe-sound";
import * as TribeTypes from "./types";

const defaultName = "Guest";
let name = defaultName;

export const expectedVersion = isDevEnvironment() ? "dev" : "25.12.4";

const roomCodeRegex = /^[0-9a-fA-F]{6}$/;
const roomCodeMessage =
  "Room code must be 6 characters long and contain only hexadecimal characters (0-9, a-f)";

// dev only debug display
function updateStateDisplay(): void {
  qs("#tribeStateDisplay")?.setText(
    `${getClientState()} - ${getRoom()?.state}`,
  );
}

function updateClientState(state: TribeTypes.ClientState): void {
  setClientState(state);
  updateStateDisplay();
}

function updateRoomState(state: TribeTypes.RoomState): void {
  if (!isInARoom()) return;
  setRoomState(state);
  updateStateDisplay();

  if (state === TribeTypes.ROOM_STATE.LOBBY) {
    navigationEvent.dispatch({ url: "/tribe", options: {} });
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
    if (isTestActive()) {
      setTestCountdown({ text: "", faded: true });
    }
    setResultsTimer({
      label: "Time left for everyone to finish",
      value: undefined,
    });
  } else if (state === TribeTypes.ROOM_STATE.SHOWING_RESULTS) {
    setTestCountdown(undefined);
    setResultsTimer({
      label: "Time left for everyone to get ready",
      value: undefined,
    });
    if (getAutoReady()) {
      TribeSocket.out.room.readyUpdate();
    }
  }
}

export async function init(): Promise<void> {
  if (getTribeMode() === "disabled") return;

  setPreloader({
    icon: "fa-circle-notch",
    spin: true,
    text: "Awaiting authentication",
    subtext: "",
    showReconnectButton: false,
  });
  await authPromise;
  setPreloader({ text: "Connecting to Tribe", subtext: "Please wait..." });

  const snapName = DB.getSnapshot()?.name;
  if (snapName !== undefined) {
    name = snapName;
    TribeSocket.updateName(name);
  }

  //todo remove, only for dev
  const lstribename = window.localStorage.getItem("tribeName");
  if (lstribename !== undefined && lstribename !== null) {
    name = lstribename;
    TribeSocket.updateName(lstribename);
  }

  setTimeout(() => {
    TribeSocket.connect();
  }, 500);
}

// clears everything tied to the current room
function reset(): void {
  clearChatMessages();
  setChatInput("");
  setTestCountdown(undefined);
  setRaceCountdown(undefined);
  setResultsTimer({ ...getResultsTimer(), value: undefined });
  setIsConfigSyncing(false);
}

function onDisconnected(text: string, subtext: string): void {
  setSocketId(undefined);
  setRoom(undefined);
  updateClientState(TribeTypes.CLIENT_STATE.DISCONNECTED);
  setIsJoiningRoom(false);
  setPreloader({
    icon: "fa-times",
    spin: false,
    text,
    subtext,
    showReconnectButton: true,
  });
  reset();
}

async function onRoomJoined(room: TribeTypes.Room): Promise<void> {
  setIsJoiningRoom(false);
  setRoom(room);
  updateClientState(TribeTypes.CLIENT_STATE.IN_ROOM);
  updateRoomState(room.state);
  await applyTribeConfig(room.config);
  TribeSound.play("join");
  setAutoReady(false);
  history.replaceState(null, "", `/tribe/${room.id}`);
}

export function joinRoom(roomId: string, fromBrowser = false): void {
  if (!roomCodeRegex.test(roomId)) {
    showNoticeNotification("Incorrect room code format");
    return;
  }

  void TribeSocket.out.room.join(roomId, fromBrowser).then((response) => {
    if (response.room) {
      void onRoomJoined(response.room);
    } else {
      setIsJoiningRoom(false);
      history.replaceState("/tribe", "", "/tribe");
    }
  });
}

export function showEnterRoomCodeModal(): void {
  showSimpleModal({
    title: "Enter room code",
    buttonText: "join",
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

//todo remove, only for dev
export function promptChangeName(): void {
  const newName = prompt("Name");
  if (newName !== "" && newName !== null) {
    window.localStorage.setItem("tribeName", newName);
    TribeSocket.out.user.setName(newName, true);
  }
}

export function initRace(): void {
  const room = getRoom();
  const everyoneReady = Object.values(room?.users ?? {}).every(
    (user) =>
      user.isLeader === true || user.isAfk === true || user.isReady === true,
  );
  if (everyoneReady) {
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

export function readyUp(): void {
  TribeSocket.out.room.readyUpdate();
}

export function sendResult(result: TribeTypes.Result): void {
  if (!isInARoom()) return;
  TribeSocket.out.room.result(result);
}

async function connect(): Promise<void> {
  setSocketId(TribeSocket.getId());
  const versionCheck =
    await TribeSocket.out.system.versionCheck(expectedVersion);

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

  setConfig("timerStyle", "mini", {
    nosave: true,
  });
  const autoJoinCode = TribeAutoJoin.getAutoJoin();
  TribeAutoJoin.clearAutoJoin();
  if (autoJoinCode !== undefined) {
    setIsJoiningRoom(true);
    setPreloader({
      text: `Joining room ${autoJoinCode}`,
      subtext: "Please wait...",
    });
  }
  updateClientState(TribeTypes.CLIENT_STATE.CONNECTED);
  if (autoJoinCode !== undefined) {
    setTimeout(() => {
      if (autoJoinCode === "dev" && isDevEnvironment()) {
        void TribeSocket.out.dev?.room();
      } else {
        joinRoom(autoJoinCode);
      }
    }, 500);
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
  } else if (Config.mode === "time") {
    progress = 100 - ((getLiveCachedTestSeconds(now) + 1) / Config.time) * 100;
  } else {
    const currentWordLen =
      TestWords.words.getCurrent()?.textWithCommit.length ?? 0;
    const localWordProgress = Math.round((inputLen / currentWordLen) * 100);
    const globalWordProgress = Math.round(
      localWordProgress * (1 / TestWords.words.length),
    );
    const outof =
      Config.mode === "words" ? Config.words : TestWords.words.length;
    const wordsProgress = Math.floor((getActiveWordIndex() / outof) * 100);
    progress = wordsProgress + globalWordProgress;
  }

  const keypresses = getKeypressesPerSecond(eventLog);

  return {
    wpm: Math.round(calculateWpm(chars.correctWord, seconds)),
    raw: Math.round(
      calculateWpm(chars.allCorrect + chars.extra + chars.incorrect, seconds),
    ),
    acc: getLiveCachedAccuracy(),
    progress,
    wordIndex: getActiveWordIndex(),
    letterIndex: inputLen,
    afk: keypresses[keypresses.length - 1] === 0,
  };
}

// system

TribeSocket.in.system.connect(() => {
  void connect();
});

TribeSocket.in.user.updateName((e) => {
  name = e.name;
});

TribeSocket.in.system.disconnect((reason, details) => {
  const roomId = getRoom()?.id;
  if (roomId !== undefined) {
    TribeAutoJoin.setAutoJoin(roomId);
  }
  //@ts-expect-error tribe
  const description = details?.["description"] as string | undefined;
  if (getActivePage() !== "tribe") {
    showErrorNotification(`Disconnected: ${description} (${reason})`, {
      customTitle: "Tribe",
    });
  }
  onDisconnected(
    "Disconnected",
    description !== undefined && description !== ""
      ? `${description} (${reason})`
      : reason,
  );
});

TribeSocket.in.system.connectFailed((err) => {
  console.error(err);
  if (getActivePage() !== "tribe") {
    showErrorNotification("Connection failed", { customTitle: "Tribe" });
  }
  onDisconnected("Connection failed", err.message);
});

TribeSocket.in.system.connectError((err) => {
  console.error(err);
  if (getActivePage() !== "tribe") {
    showErrorNotification("Connection error", { customTitle: "Tribe" });
  }
  onDisconnected("Connection error", err.message);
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
    showErrorNotification(data.message, { customTitle: "Tribe" });
  }
});

// room

TribeSocket.in.room.joined((data) => {
  void onRoomJoined(data.room);
});

TribeSocket.in.room.playerJoined((data) => {
  if (!isInARoom()) return;
  addUser(data.user);
  TribeSound.play("join");
});

TribeSocket.in.room.playerLeft((data) => {
  if (!isInARoom()) return;
  removeUser(data.userId);
  TribeSound.play("leave");
  TribeCarets.destroy(data.userId);
});

TribeSocket.in.room.left(() => {
  setRoom(undefined);
  updateClientState(TribeTypes.CLIENT_STATE.CONNECTED);
  if (getActivePage() !== "tribe") {
    navigationEvent.dispatch({ url: "/tribe", options: {} });
  }
  TribeCarets.destroyAll();
  TribeSound.play("leave");
  reset();
  history.replaceState(null, "", `/tribe`);
  name = defaultName;
});

TribeSocket.in.room.visibilityChanged((data) => {
  setRoomIsPrivate(data.isPrivate);
});

TribeSocket.in.room.nameChanged((data) => {
  setRoomName(data.name);
});

TribeSocket.in.room.userIsReady((data) => {
  updateUser(data.userId, { isReady: true });
});

TribeSocket.in.room.userAfkUpdate((data) => {
  updateUser(data.userId, { isAfk: data.isAfk });
});

TribeSocket.in.room.leaderChanged((data) => {
  setLeader(data.userId);
});

TribeSocket.in.room.chattingChanged((data) => {
  updateUser(data.userId, { isChatting: data.isChatting });
});

TribeSocket.in.room.chatMessage((data) => {
  let message = data.message.trim();
  // the message is escaped by the server
  const mentionRegex = new RegExp(
    `&#64;${escapeRegExp(escapeHTML(name))}${
      data.from?.isLeader ? "|ready|&#64;everyone" : ""
    }`,
    "i",
  );
  if (!data.isSystem && data.from?.id !== TribeSocket.getId()) {
    if (mentionRegex.test(message)) {
      if (getActivePage() !== "tribe" && getActivePage() !== "test") {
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
      TribeSound.play("chat");
    }
  }

  void receiveMessage(data.isSystem, data.from?.id, message);
});

TribeSocket.in.room.configChanged(async (data, callback) => {
  if (!isInARoom()) return;
  setRoomConfig(data.config);
  await applyTribeConfig(data.config);
  setIsConfigSyncing(false);
  callback(true);
});

TribeSocket.in.room.usersUpdate((data) => {
  for (const [userId, user] of Object.entries(data)) {
    updateUser(userId, {
      isTyping: user.isTyping,
      isAfk: user.isAfk,
      isReady: user.isReady,
      isChatting: user.isChatting,
    });
  }
});

TribeSocket.in.room.stateChanged((data) => {
  updateRoomState(data.state);
});

// race

TribeSocket.in.room.initRace((data) => {
  updateRoomState(TribeTypes.ROOM_STATE.RACE_INIT);
  if (!getSelf()?.isTyping) {
    // spectating from the lobby
    if (getActivePage() !== "tribe") {
      navigationEvent.dispatch({
        url: "/tribe",
        options: { tribeOverride: true },
      });
    }
    return;
  }
  setRoomSeed(data.seed);
  Random.setSeed(getRoom()?.seed.toString() ?? "");
  navigationEvent.dispatch({
    url: "/",
    options: { tribeOverride: true, force: true },
  });
  setRaceCountdown("");
  TribeSound.play("start");
  TribeCarets.init();
});

TribeSocket.in.room.countdown((data) => {
  setRaceCountdown(data.time.toString());
  if (data.time <= 3) TribeSound.play("cd");
});

TribeSocket.in.room.raceStarted(() => {
  updateRoomState(TribeTypes.ROOM_STATE.RACE_ONGOING);
  if (!getSelf()?.isTyping) return;
  TribeSound.play("cd_go");
  setRaceCountdown(undefined);
  setTimeout(() => {
    if (!isTestActive()) {
      timerEvent.dispatch({ key: "start" });
    }
  }, 500);
});

TribeSocket.in.room.progressUpdate((data) => {
  const room = getRoom();
  if (!room) return;

  setRoomMinMax({
    maxWpm: data.roomMaxWpm,
    maxRaw: data.roomMaxRaw,
    minWpm: data.roomMinWpm,
    minRaw: data.roomMinRaw,
  });

  if (isRaceActive() && isTestActive()) {
    TribeSocket.out.room.progressUpdate(buildProgress(room, performance.now()));
  }

  TribeCarets.updateAndAnimate(data.users);

  for (const [userId, userProgress] of Object.entries(data.users)) {
    if (room.users[userId]?.isFinished !== false) continue;
    setUserProgress(userId, userProgress);
  }
});

TribeSocket.in.room.userResult((data) => {
  const room = getRoom();
  if (room?.users[data.userId] === undefined) return;
  setUserResult(data.userId, data.result);

  const user = getRoom()?.users[data.userId];
  if (user !== undefined && hasGoodResult(user)) {
    TribeCarets.destroy(data.userId);
  } else {
    const resolve = data.result?.resolve;
    if (resolve === undefined || ("failed" in resolve && resolve.failed)) {
      TribeCarets.setError(data.userId, true);
    }
    if (resolve === undefined || ("valid" in resolve && !resolve.valid)) {
      TribeCarets.destroy(data.userId);
    }
  }
  if (!isTestActive() && getResultVisible()) TribeCarets.destroyAll();
});

TribeSocket.in.room.finishTimerCountdown((data) => {
  updateTimer(data.time.toString());
});

TribeSocket.in.room.readyTimerCountdown((data) => {
  updateTimer(data.time.toString());
});

function updateTimer(value: string): void {
  if (isTestActive()) {
    setTestCountdown((countdown) =>
      countdown === undefined ? undefined : { ...countdown, text: value },
    );
  } else {
    setResultsTimer({ ...getResultsTimer(), value });
  }
}

TribeSocket.in.room.raceForceFinish((data) => {
  if (isTestActive()) {
    timerEvent.dispatch({ key: "fail", value: data.reason });
  }
});

TribeSocket.in.room.readyTimerOver(() => {
  setTestCountdown(undefined);
  setResultsTimer({ ...getResultsTimer(), value: undefined });
});

TribeSocket.in.room.finalPositions((data) => {
  if (!isInARoom()) return;
  setFinalPositions(data.positions, data.miniCrowns);

  const winners = data.positions["1"];
  if (!winners) return;

  if (winners.some((u) => u.id === TribeSocket.getId())) {
    TribeSound.play("finish_win");
    TribeSound.play("glow");
  } else {
    TribeSound.play("finish");
  }
});

window.addEventListener("beforeunload", () => {
  if (getClientState() !== TribeTypes.CLIENT_STATE.DISCONNECTED) {
    TribeSocket.disconnect();
  }
});
