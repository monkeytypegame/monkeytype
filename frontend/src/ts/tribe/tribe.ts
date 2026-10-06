import * as DB from "../db";
import * as TribePages from "./tribe-pages";
import * as TribePagePreloader from "./pages/tribe-page-preloader";
import * as TribePageMenu from "./pages/tribe-page-menu";
import * as TribePageLobby from "./pages/tribe-page-lobby";
import * as TribeSound from "./tribe-sound";
import * as TribeChat from "./tribe-chat";
import * as TribeConfig from "./tribe-config";
import * as TribeCountdown from "./tribe-countdown";
import * as TribeBars from "./tribe-bars";
import * as TribeResults from "./tribe-results";
import * as TribeUserList from "./tribe-user-list";
import * as TribeButtons from "./tribe-buttons";
import * as TribeChartController from "./tribe-chart-controller";
import * as TribeDelta from "./tribe-delta";
import * as Random from "../utils/random";
import TribeSocket from "./tribe-socket";
import {
  addUser,
  clearReadyFlags,
  getAutoReady,
  getRoom,
  getSelf,
  getClientState,
  isInARoom,
  isRaceActive,
  removeUser,
  resetUsersForRace,
  setAutoReady,
  setLeader,
  setRoom,
  setRoomConfig,
  setRoomIsPrivate,
  setRoomMinMax,
  setRoomName,
  setRoomSeed,
  setRoomState,
  setSocketId,
  setClientState,
  setUserPoints,
  setUserProgress,
  setUserResult,
  updateUser,
} from "../states/tribe";
import { escapeRegExp, escapeHTML } from "../utils/misc";
import { getTribeMode } from "../utils/tribe";
import * as TestWords from "../test/test-words";
import * as TribeCarets from "./tribe-carets";
import * as TribeTypes from "./types";
import * as TribeAutoJoin from "./tribe-auto-join";
import { authPromise } from "../firebase";
import { qs } from "../utils/dom";

import { ColorName } from "../constants/themes";
import { isDevEnvironment } from "../utils/env";
import { navigationEvent } from "../events/navigation";
import {
  showErrorNotification,
  showNoticeNotification,
  showSuccessNotification,
} from "../states/notifications";
import { setConfig } from "../config/setters";
import { getActivePage } from "../states/core";
import { timerEvent } from "../events/timer";
import { Config } from "../config/store";
import { showSimpleModal } from "../states/simple-modal";
import { z } from "zod";
import {
  getActiveWordIndex,
  getResultVisible,
  isTestActive,
} from "../states/test";
import { buildEventLog, getCurrentInput } from "../test/events/data";
import { getChars, getKeypressesPerSecond } from "../test/events/stats";
import {
  getLiveCachedAccuracy,
  getLiveCachedTestDurationMs,
  getLiveCachedTestSeconds,
} from "../test/events/live-cache";
import { calculateWpm } from "../utils/numbers";

const defaultName = "Guest";
let name = "Guest";

export const expectedVersion = isDevEnvironment() ? "dev" : "25.12.4";

function updateClientState(state: TribeTypes.ClientState): void {
  setClientState(state);

  qs("#tribeStateDisplay")?.setText(
    `${getClientState()} - ${getRoom()?.state}`,
  );
}

function updateRoomState(state: TribeTypes.RoomState): void {
  if (!isInARoom()) return;
  setRoomState(state);

  TribeButtons.update();
  qs("#tribeStateDisplay")?.setText(
    `${getClientState()} - ${getRoom()?.state}`,
  );

  if (state === TribeTypes.ROOM_STATE.LOBBY) {
    TribePageLobby.enableNameVisibilityButtons();
    TribeBars.hide("tribe");
    navigationEvent.dispatch({ url: "/tribe", options: {} });
  } else if (state === TribeTypes.ROOM_STATE.RACE_INIT) {
    TribePageLobby.disableConfigButtons();
    TribePageLobby.disableNameVisibilityButtons();
    const self = getSelf();
    if (self && (self.isReady || self.isLeader)) {
      showSuccessNotification("Race is starting...", {
        customTitle: "Tribe",
      });
    }
  } else if (state === TribeTypes.ROOM_STATE.RACE_COUNTDOWN) {
    resetUsersForRace();
    qs("#tribeMiniChartCustomTooltip")?.remove();
    TribeUserList.update("lobby");
    TribeChartController.destroyAllCharts();
  } else if (state === TribeTypes.ROOM_STATE.RACE_ONGOING) {
    clearReadyFlags();
  } else if (state === TribeTypes.ROOM_STATE.RACE_ONE_FINISHED) {
    if (isTestActive()) {
      TribeCountdown.update("");
      TribeCountdown.show(true);
    }
    TribeResults.updateTimerText("Time left for everyone to finish");
  } else if (state === TribeTypes.ROOM_STATE.RACE_AWAITING_RESULTS) {
    //
  } else if (state === TribeTypes.ROOM_STATE.SHOWING_RESULTS) {
    TribeResults.hideTimer();
    TribeCountdown.hide();
    TribeResults.updateTimerText("Time left for everyone to get ready");
    void TribeChartController.drawAllCharts();
    if (getAutoReady()) {
      TribeSocket.out.room.readyUpdate();
    }
  } else if (state === TribeTypes.ROOM_STATE.READY_TO_CONTINUE) {
    TribePageLobby.enableNameVisibilityButtons();
    TribePageLobby.enableConfigButtons();
    TribeButtons.update();
  }
}

export async function init(): Promise<void> {
  if (getTribeMode() === "disabled") return;

  TribePagePreloader.hideReconnectButton();
  TribePagePreloader.updateIcon("circle-notch", true);
  TribePagePreloader.updateText("Awaiting authentication");
  await authPromise;
  TribePagePreloader.updateText("Connecting to Tribe");
  TribePagePreloader.updateSubtext("Please wait...");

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

  if (!isDevEnvironment()) {
    qs(".pageTribe .menu .devRoom")?.remove();
  }

  setTimeout(() => {
    TribeSocket.connect();
  }, 500);
}

async function reset(): Promise<void> {
  TribeUserList.reset();
  TribeResults.reset();
  TribeChat.clearHistory();
  TribeChat.reset("lobby");
  TribeChat.reset("result");
  TribeBars.hide();
  TribePageLobby.reset();
  TribeBars.reset();
}

async function onRoomJoined(room: TribeTypes.Room): Promise<void> {
  setRoom(room);
  updateClientState(TribeTypes.CLIENT_STATE.IN_ROOM);
  updateRoomState(room.state);
  await TribePageLobby.init();
  await TribeConfig.apply(room.config);
  void TribePages.change("lobby");
  TribeSound.play("join");
  TribeChat.updateSuggestionData();
  setAutoReady(false);
  history.replaceState(null, "", `/tribe/${room.id}`);
}

/**
 * Fills the tribe parts of the result screen. Called when the result is shown.
 */
export function updateResultScreen(): void {
  if (!isInARoom()) return;

  TribeResults.update("result");
  TribeUserList.update("result");
  TribeButtons.update();

  void TribeChat.fill("result").then(() => {
    TribeChat.scrollChat();
  });

  const room = getRoom();
  if (room === undefined) return;
  for (const userId of Object.keys(room.users)) {
    if (userId === getSelf()?.id) continue;
    if (room.users[userId]?.isFinished) {
      void TribeChartController.drawChart(userId);
    }
  }
}

export function joinRoom(roomId: string, fromBrowser = false): void {
  if (!/^[a-f0-9]{6}$/i.test(roomId)) {
    showNoticeNotification("Incorrect room code format");
    return;
  }

  void TribeSocket.out.room.join(roomId, fromBrowser).then((response) => {
    if (response.room) {
      void onRoomJoined(response.room);
    } else {
      void TribePages.change("menu");
      history.replaceState("/tribe", "", "/tribe");
    }
  });
}

export function initRace(): void {
  let everyoneReady = true;
  const room = getRoom();
  if (room?.users) {
    for (const user of Object.values(room.users)) {
      if (user.isLeader || user.isAfk) continue;
      if (!user.isReady) {
        everyoneReady = false;
      }
    }
  }
  if (everyoneReady) {
    TribeSocket.out.room.init();
  } else {
    // TribeStartRacePopup.show();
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
}

export function readyUp(): void {
  TribeSocket.out.room.readyUpdate();
}

async function connect(): Promise<void> {
  setSocketId(TribeSocket.getId());
  const versionCheck =
    await TribeSocket.out.system.versionCheck(expectedVersion);

  if (versionCheck.status !== "ok") {
    TribeSocket.disconnect();
    TribePagePreloader.updateIcon("exclamation-triangle");
    TribePagePreloader.updateText(
      `Version mismatch.<br>Try refreshing or clearing cache.<br><br>Client version: ${expectedVersion}<br>Server version: ${versionCheck.version}`,
      true,
    );
    TribePagePreloader.hideReconnectButton();
    TribePagePreloader.updateSubtext("");
    return;
  }

  setConfig("timerStyle", "mini", {
    nosave: true,
  });
  TribePageMenu.enableButtons();
  updateClientState(TribeTypes.CLIENT_STATE.CONNECTED);
  const autoJoinCode = TribeAutoJoin.getAutoJoin();
  if (autoJoinCode !== undefined) {
    TribePagePreloader.updateText(`Joining room ${autoJoinCode}`);
    TribePagePreloader.updateSubtext("Please wait...");

    setTimeout(() => {
      if (autoJoinCode === "dev" && isDevEnvironment()) {
        void TribeSocket.out.dev?.room();
      } else {
        joinRoom(autoJoinCode);
      }
    }, 500);
  } else {
    void TribePages.change("menu");
  }
}

TribeSocket.in.system.connect(() => {
  void connect();
});

qs(".tribechangename")?.on("click", () => {
  const name = prompt("Name");
  if (name !== "" && name !== null) {
    window.localStorage.setItem("tribeName", name); //todo remove, only for dev
    TribeSocket.out.user.setName(name, true);
  }
});

TribeSocket.in.user.updateName((e) => {
  name = e.name;
});

TribeSocket.in.system.disconnect((reason, details) => {
  const roomId = getRoom()?.id;
  if (roomId !== undefined) {
    TribeAutoJoin.setAutoJoin(roomId);
  }
  setRoom(undefined);
  setSocketId(undefined);
  updateClientState(TribeTypes.CLIENT_STATE.DISCONNECTED);
  TribeDelta.hide();
  TribeCountdown.hide();

  if (!qs(".pageTribe")?.hasClass("active")) {
    showErrorNotification(
      //@ts-expect-error tribe
      `Disconnected: ${details?.["description"]} (${reason})`,
      {
        customTitle: "Tribe",
      },
    );
  }
  void TribePages.change("preloader");
  TribePagePreloader.updateIcon("times");
  TribePagePreloader.updateText(`Disconnected`);
  //@ts-expect-error tribe
  const description = details?.["description"] as string | undefined;
  let str = reason;
  if (description !== undefined && description !== "") {
    str = `${description} (${reason})`;
  }
  TribePagePreloader.updateSubtext(str);
  TribePagePreloader.showReconnectButton();

  void reset();
});

TribeSocket.in.system.connectFailed((err) => {
  updateClientState(TribeTypes.CLIENT_STATE.DISCONNECTED);
  console.error(err);
  if (!qs(".pageTribe")?.hasClass("active")) {
    showErrorNotification("Connection failed", {
      customTitle: "Tribe",
    });
  }
  setSocketId(undefined);
  setRoom(undefined);
  TribeDelta.hide();
  TribeCountdown.hide();
  void TribePages.change("preloader");
  TribePagePreloader.updateIcon("times");
  TribePagePreloader.updateText("Connection failed");
  TribePagePreloader.updateSubtext(err.message);
  TribePagePreloader.showReconnectButton();
  void reset();
});

TribeSocket.in.system.connectError((err) => {
  updateClientState(TribeTypes.CLIENT_STATE.DISCONNECTED);
  console.error(err);
  if (!qs(".pageTribe")?.hasClass("active")) {
    showErrorNotification("Connection error", {
      customTitle: "Tribe",
    });
  }
  TribeDelta.hide();
  TribeCountdown.hide();
  setSocketId(undefined);
  setRoom(undefined);
  void TribePages.change("preloader");
  TribePagePreloader.updateIcon("times");
  TribePagePreloader.updateText(`Connection error`);
  TribePagePreloader.updateSubtext(err.message);
  TribePagePreloader.showReconnectButton();
  void reset();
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
    showSuccessNotification(data.message, {
      customTitle: "Tribe",
    });
  } else if ((data.level ?? 0) === 0) {
    showNoticeNotification(data.message, {
      customTitle: "Tribe",
    });
  } else if (data.level === -1) {
    showErrorNotification(data.message, {
      customTitle: "Tribe",
    });
  }
});

TribeSocket.in.room.joined((data) => {
  void onRoomJoined(data.room);
});

TribeSocket.in.room.playerJoined((data) => {
  if (isInARoom()) {
    addUser(data.user);
    TribeUserList.update();
    TribeSound.play("join");
    TribeChat.updateSuggestionData();
    // TribeButtons.update("lobby")
  }
});

TribeSocket.in.room.playerLeft((data) => {
  if (isInARoom()) {
    removeUser(data.userId);
    TribeUserList.update();
    TribeSound.play("leave");
    TribeButtons.update();
    TribeBars.fadeUser(undefined, data.userId);
    TribeCarets.destroy(data.userId);
    TribeResults.fadeUser("result", data.userId);
    TribeResults.update("result", data.userId);
    TribeChat.updateSuggestionData();
    TribeChat.updateIsTyping();
  }
});

TribeSocket.in.room.left(() => {
  setRoom(undefined);
  updateClientState(TribeTypes.CLIENT_STATE.CONNECTED);
  TribePageMenu.enableButtons();
  if (!qs(".pageTribe")?.hasClass("active")) {
    navigationEvent.dispatch({ url: "/tribe", options: {} });
  }
  TribeCarets.destroyAll();
  TribeSound.play("leave");
  void TribePages.change("menu").then(() => {
    void reset();
  });
  history.replaceState(null, "", `/tribe`);
  TribeChat.updateIsTyping();
  name = defaultName;
});

TribeSocket.in.room.visibilityChanged((data) => {
  if (!isInARoom()) return;
  setRoomIsPrivate(data.isPrivate);
  TribePageLobby.updateVisibility();
});

TribeSocket.in.room.nameChanged((data) => {
  if (!isInARoom()) return;
  setRoomName(data.name);
  TribePageLobby.updateRoomName();
});

TribeSocket.in.room.userIsReady((data) => {
  if (!isInARoom()) return;
  updateUser(data.userId, { isReady: true });
  TribeUserList.update();
  TribeButtons.update();
});

TribeSocket.in.room.userAfkUpdate((data) => {
  if (getRoom()?.users[data.userId] === undefined) return;
  updateUser(data.userId, { isAfk: data.isAfk });
  TribeUserList.update();
  TribeButtons.update();
});

TribeSocket.in.room.leaderChanged((data) => {
  if (getRoom()?.users[data.userId] === undefined) return;
  setLeader(data.userId);
  TribeUserList.update();
  TribeButtons.update();
  TribePageLobby.updateVisibility();
  TribePageLobby.updateRoomName();
});

TribeSocket.in.room.chattingChanged((data) => {
  if (getRoom()?.users[data.userId] === undefined) return;
  updateUser(data.userId, { isChatting: data.isChatting });
  TribeChat.updateIsTyping();
});

TribeSocket.in.room.chatMessage((data) => {
  data.message = data.message.trim();
  const regexString = `&#64;${escapeRegExp(escapeHTML(name))}${
    data.from?.isLeader ? "|ready|&#64;everyone" : ""
  }`;
  const nameregex = new RegExp(regexString, "i");
  if (!data.isSystem && data.from?.id !== TribeSocket.getId()) {
    if (nameregex.test(data.message)) {
      if (getActivePage() !== "tribe" && getActivePage() !== "test") {
        showNoticeNotification(data.message, {
          //allowing html because the message is already escaped on the server
          durationMs: 3000,
          customTitle: "Mention",
          customIcon: "at",
          useInnerHtml: true,
        });
      }
      TribeSound.play("chat_mention");
      data.message = data.message.replace(
        nameregex,
        "<span class='mention'>$&</span>",
      );
    } else {
      TribeSound.play("chat");
    }
  }

  TribeChat.appendMessage(data.isSystem, data.from?.id, data.message);
});

// socket.on("room_config_changed", (e) => {
TribeSocket.in.room.configChanged(async (data, callback) => {
  if (!isInARoom()) return;
  setRoomConfig(data.config);
  // for (const user of Object.values(room.users)) {
  //   if (user.isReady) {
  //     user.isReady = false;
  //   }
  // }
  await TribeConfig.apply(data.config);
  TribePageLobby.updateRoomConfig();
  TribeButtons.enableStartButton();
  TribeConfig.setLoadingIndicator(false);
  TribeUserList.update();
  callback(true);
});

// socket.on("room_init_race", (e) => {
TribeSocket.in.room.initRace((data) => {
  updateRoomState(TribeTypes.ROOM_STATE.RACE_INIT);
  if (getSelf()?.isTyping) {
    TribeResults.init("result");
    TribeBars.init("test");
    TribeBars.show("test");
  } else {
    //TODO update lobby bars
    if (getActivePage() !== "tribe") {
      navigationEvent.dispatch({
        url: "/tribe",
        options: { tribeOverride: true },
      });
    }
    TribeBars.init("tribe");
    TribeBars.show("tribe");
    return;
  }
  setRoomSeed(data.seed);
  Random.setSeed(getRoom()?.seed.toString() ?? "");
  navigationEvent.dispatch({
    url: "/",
    options: { tribeOverride: true, force: true },
  });
  TribeDelta.reset();
  TribeDelta.showBar();
  TribeCountdown.show2();
  TribeSound.play("start");
  TribeCarets.init();
});

TribeSocket.in.room.stateChanged((data) => {
  updateRoomState(data.state);
});

TribeSocket.in.room.countdown((data) => {
  TribeCountdown.update2(data.time.toString());
  if (data.time <= 3) TribeSound.play("cd");
});

TribeSocket.in.room.usersUpdate((data) => {
  if (!isInARoom()) return;

  let isChattingChanged = false;
  for (const [userId, user] of Object.entries(data)) {
    if (user.isChatting !== undefined) isChattingChanged = true;
    updateUser(userId, {
      isTyping: user.isTyping,
      isAfk: user.isAfk,
      isReady: user.isReady,
      isChatting: user.isChatting,
    });
  }
  TribeUserList.update("lobby");
  TribeUserList.update("result");
  TribeButtons.update();
  if (isChattingChanged) {
    TribeChat.updateIsTyping();
  }
});

TribeSocket.in.room.raceStarted(() => {
  updateRoomState(TribeTypes.ROOM_STATE.RACE_ONGOING);
  if (!getSelf()?.isTyping) return;
  TribeSound.play("cd_go");
  TribeCountdown.hide2();
  setTimeout(() => {
    if (!isTestActive()) {
      timerEvent.dispatch({ key: "start" });
    }
  }, 500);
});

// socket.on("room_progress_update", (e) => {
TribeSocket.in.room.progressUpdate((data) => {
  const room = getRoom();
  if (!room) return;

  const now = performance.now();

  setRoomMinMax({
    maxWpm: data.roomMaxWpm,
    maxRaw: data.roomMaxRaw,
    minWpm: data.roomMinWpm,
    minRaw: data.roomMinRaw,
  });

  if (isRaceActive() && isTestActive()) {
    const eventLog = buildEventLog();

    const chars = getChars(eventLog, true);

    const currentTestDurationMs = getLiveCachedTestDurationMs(now);
    const acc = getLiveCachedAccuracy();
    const wpmAndRaw = {
      wpm: Math.round(
        calculateWpm(chars.correctWord, currentTestDurationMs / 1000),
      ),
      raw: Math.round(
        calculateWpm(
          chars.allCorrect + chars.extra + chars.incorrect,
          currentTestDurationMs / 1000,
        ),
      ),
    };

    let progress = 0;
    // const inputLen = TestInput.input.current.length;
    const inputLen = getCurrentInput().length;
    if (Config.mode === "time") {
      progress =
        100 - ((getLiveCachedTestSeconds(now) + 1) / Config.time) * 100;
    } else {
      const currentWordLen =
        TestWords.words.getCurrent()?.textWithCommit.length ?? 0;
      const localWordProgress = Math.round((inputLen / currentWordLen) * 100);

      const globalWordProgress = Math.round(
        localWordProgress * (1 / TestWords.words.length),
      );

      let outof = TestWords.words.length;
      if (Config.mode === "words") {
        outof = Config.words;
      }

      const wordsProgress = Math.floor((getActiveWordIndex() / outof) * 100);

      progress = wordsProgress + globalWordProgress;
    }

    if (TribeConfig.isConfigInfinite(room.config)) {
      progress = 0;
    }

    const keypresses = getKeypressesPerSecond(eventLog);

    const lastKeypressesCountIs0 = keypresses[keypresses.length - 1] === 0;

    TribeSocket.out.room.progressUpdate({
      wpm: wpmAndRaw.wpm,
      raw: wpmAndRaw.raw,
      acc,
      progress,
      wordIndex: getActiveWordIndex(),
      letterIndex: inputLen,
      afk: lastKeypressesCountIs0,
    });
  }

  TribeCarets.updateAndAnimate(data.users);

  for (const [userId, userProgress] of Object.entries(data.users)) {
    if (room.users[userId] === undefined) continue;
    setUserProgress(userId, userProgress);
    if (userId === TribeSocket.getId()) {
      TribeDelta.update();
    }
    //todo only update one
    if (room.users[userId].isFinished === false) {
      TribeBars.update("test", userId);
      TribeBars.update("tribe", userId);
      TribeResults.updateBar("result", userId);
      TribeResults.updateWpmAndAcc(
        "result",
        userId,
        userProgress.wpm,
        userProgress.acc,
      );
    }
  }
});

// socket.on("room_user_result", (e) => {
TribeSocket.in.room.userResult((data) => {
  const room = getRoom();
  if (!room) return;
  if (room.users[data.userId] === undefined) return;
  setUserResult(data.userId, data.result);
  const resolve = data.result?.resolve;
  if (
    resolve === undefined ||
    ("valid" in resolve && !resolve.valid) ||
    ("saved" in resolve && !resolve.saved) ||
    ("failed" in resolve && resolve.failed)
  ) {
    //todo only one

    let color: ColorName | undefined = undefined;
    if (resolve === undefined || ("failed" in resolve && resolve.failed)) {
      color = "colorfulError";
      TribeCarets.setError(data.userId, true);
    }

    TribeBars.fadeUser("test", data.userId, color);
    TribeBars.fadeUser("tribe", data.userId, color);
    if (!TribeConfig.isConfigInfinite(room.config)) {
      TribeResults.fadeUser("result", data.userId);
    }
    if (resolve === undefined || ("valid" in resolve && !resolve.valid)) {
      TribeCarets.destroy(data.userId);
    }
  } else {
    TribeCarets.destroy(data.userId);
    if (room.config.mode !== "time") {
      TribeBars.completeBar("test", data.userId);
      TribeBars.completeBar("tribe", data.userId);
      TribeResults.updateBar("result", data.userId, 100);
    }
  }
  if (!isTestActive() && getResultVisible()) {
    TribeCarets.destroyAll();
    TribeResults.update("result", data.userId);
    TribeUserList.update("result");
    // setTimeout(async () => {
    void TribeChartController.drawChart(data.userId).then(() => {
      void TribeChartController.updateChartMaxValues();
    });

    // const s = getRoom()?.state;

    // if (
    //   s === TribeTypes.ROOM_STATE.SHOWING_RESULTS ||
    //   s === TribeTypes.ROOM_STATE.READY_TO_CONTINUE
    // ) {
    //   }
    // }, 250);
  }
});

TribeSocket.in.room.finishTimerCountdown((data) => {
  if (isTestActive()) {
    TribeCountdown.update(data.time.toString());
  } else {
    TribeResults.updateTimer(data.time.toString());
  }
});

TribeSocket.in.room.raceForceFinish((data) => {
  if (isTestActive()) {
    timerEvent.dispatch({ key: "fail", value: data.reason });
  }
});

TribeSocket.in.room.readyTimerCountdown((data) => {
  if (isTestActive()) {
    TribeCountdown.update(data.time.toString());
  } else {
    TribeResults.updateTimer(data.time.toString());
  }
});

TribeSocket.in.room.readyTimerOver(() => {
  TribeCountdown.hide();
  TribeResults.hideTimer();
});

// TribeSocket.in.room.backToLobby(() => {
//   NavigationEvent.dispatch("/tribe");
// });

TribeSocket.in.room.finalPositions((data) => {
  const room = getRoom();
  if (!room) return;
  TribeResults.updatePositions("result", data.positions, true);
  TribeResults.updateMiniCrowns("result", data.miniCrowns);
  for (const userArray of Object.values(data.positions)) {
    for (const user of userArray) {
      setUserPoints(user.id, user.newPointsTotal);
    }
  }
  TribeUserList.update();

  let localGlow = false;

  const positions = data.positions["1"];

  if (!positions) return;

  for (const winner of positions) {
    if (winner.id === TribeSocket.getId()) {
      localGlow = true;
    }

    let isGlowing = false;
    if (
      data.miniCrowns.wpm.includes(winner.id) &&
      data.miniCrowns.acc.includes(winner.id) &&
      data.miniCrowns.raw.includes(winner.id) &&
      data.miniCrowns.consistency.includes(winner.id)
    ) {
      isGlowing = true;
    }

    TribeResults.showCrown("result", winner.id, isGlowing);
  }

  if (positions.some((u) => u.id === TribeSocket.getId())) {
    TribeSound.play("finish_win");
    if (localGlow) {
      TribeSound.play("glow");
    }
  } else {
    TribeSound.play("finish");
  }
});

qs("html")?.onChild(
  "click",
  ".pageTribe .tribePage.lobby .lobbyButtons .startTestButton, .pageTest #tribeResultBottom .buttons .startTestButton",
  () => {
    initRace();
  },
);

qs(".pageTribe .tribePage.preloader button.reconnectButton")?.on(
  "click",
  () => {
    TribePagePreloader.hideReconnectButton();
    void init();
  },
);

qs(".pageTribe .menu .customRooms #enterRoomCode")?.on("click", (e) => {
  if ((e.currentTarget as HTMLElement | null)?.classList.contains("disabled")) {
    return; //todo is this check needed
  }
  showSimpleModal({
    title: "Enter room code",
    buttonText: "join",
    schema: z.object({
      code: z.string().regex(/^[0-9a-fA-F]{6}$/, {
        message:
          "Room code must be 6 characters long and contain only hexadecimal characters (0-9, a-f)",
      }),
    }),
    inputs: {
      code: {
        type: "text",
        placeholder: "room code",
        initVal: "",
        validation: {
          isValid: async (val: string) => {
            if (/^[0-9a-fA-F]{6}$/.test(val)) {
              return true;
            } else {
              return "Room code must be 6 characters long and contain only hexadecimal characters (0-9, a-f)";
            }
          },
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
});

window.addEventListener("beforeunload", () => {
  if (getClientState() !== TribeTypes.CLIENT_STATE.DISCONNECTED) {
    TribeSocket.disconnect();
  }
});
