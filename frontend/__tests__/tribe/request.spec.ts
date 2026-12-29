import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { restartTest, openRaceTest } = vi.hoisted(() => ({
  restartTest: vi.fn(),
  openRaceTest: vi.fn(),
}));
vi.mock("../../src/ts/test/test-logic", () => ({
  restartTest,
  fail: vi.fn(),
  finish: vi.fn(),
  startTest: vi.fn(),
}));
vi.mock("../../src/ts/tribe/navigate", () => ({
  navigateTribe: vi.fn(),
  openRaceTest,
}));
vi.mock("../../src/ts/tribe/tribe-socket/packet-log", () => ({
  logPackets: vi.fn(),
}));
vi.mock("../../src/ts/tribe/tribe-sound", () => ({
  load: vi.fn(),
  play: vi.fn(),
}));
vi.mock("../../src/ts/states/router", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  getRoutePage: () => "tribe",
}));

import * as TribeState from "../../src/ts/states/tribe";
import {
  createRoom,
  isCreatingRoom,
  isMatchmakingJoining,
  joinMatchmaking,
  joinRoom,
} from "../../src/ts/tribe/tribe";
import {
  request,
  REQUEST_TIMEOUT_MS,
  RequestDisconnectedError,
  RequestTimeoutError,
} from "../../src/ts/tribe/tribe-socket/request";
import Socket from "../../src/ts/tribe/tribe-socket/socket";
import { CLIENT_STATE } from "../../src/ts/tribe/types";

type Sent = { event: string; args: unknown[] };
let sent: Sent[] = [];

function fire(event: string, ...args: unknown[]): void {
  for (const listener of Socket.listeners(event as "disconnect")) {
    (listener as (...params: unknown[]) => void)(...args);
  }
}

function drop(reason: string): void {
  Socket.connected = false;
  fire("disconnect", reason);
}

/** Answers the last request of this event. */
function answer(event: string, value: unknown): void {
  const last = sent.findLast((it) => it.event === event);
  if (last === undefined) throw new Error(`${event} was not sent`);
  (last.args.at(-1) as (value: unknown) => void)(value);
}

const flush = async (): Promise<void> => {
  await vi.advanceTimersByTimeAsync(0);
};

beforeEach(() => {
  vi.useFakeTimers();
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  sent = [];
  Socket.connected = true;
  vi.spyOn(Socket, "emit").mockImplementation((event, ...args) => {
    sent.push({ event, args });
    return Socket;
  });
  vi.spyOn(Socket, "disconnect").mockImplementation(() => {
    if (Socket.connected) drop("io client disconnect");
    return Socket;
  });
});

afterEach(() => {
  if (Socket.connected) drop("transport close");
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe("request", () => {
  it("resolves with the answer", async () => {
    const result = request("system_time");
    answer("system_time", { serverTime: 5 });
    await expect(result).resolves.toEqual({ serverTime: 5 });
    expect(vi.getTimerCount()).toBe(0);
  });

  it("rejects without an answer in time, a late one is ignored", async () => {
    const result = request("room_join", { roomId: "a" });
    const check = expect(result).rejects.toBeInstanceOf(RequestTimeoutError);
    await vi.advanceTimersByTimeAsync(REQUEST_TIMEOUT_MS);
    await check;
    expect(() => answer("room_join", {})).not.toThrow();
  });

  it("rejects at once when the connection closes", async () => {
    const result = request("system_time");
    const check = expect(result).rejects.toBeInstanceOf(
      RequestDisconnectedError,
    );
    drop("transport close");
    await check;
    expect(vi.getTimerCount()).toBe(0);
  });

  it("sends nothing while disconnected", async () => {
    Socket.connected = false;
    await expect(request("system_time")).rejects.toBeInstanceOf(
      RequestDisconnectedError,
    );
    expect(sent).toEqual([]);
  });
});

describe("requests of the tribe page", () => {
  beforeEach(() => {
    TribeState.setClientState(CLIENT_STATE.CONNECTED);
  });

  const expectNoResponse = (): void => {
    expect(Socket.disconnect).toHaveBeenCalled();
    expect(TribeState.getClientState()).toBe(CLIENT_STATE.DISCONNECTED);
    expect(TribeState.preloader.text).toBe("The tribe server didn't respond");
    expect(TribeState.preloader.showReconnectButton).toBe(true);
  };

  it("a disconnect while joining matchmaking frees its buttons", async () => {
    joinMatchmaking(0);
    expect(isMatchmakingJoining()).toBe(true);
    drop("transport close");
    await flush();
    expect(isMatchmakingJoining()).toBe(false);
    // the drop's own message stays
    expect(TribeState.preloader.text).toBe("Disconnected");
  });

  it("matchmaking without an answer disconnects, a late one is ignored", async () => {
    joinMatchmaking(0);
    await vi.advanceTimersByTimeAsync(REQUEST_TIMEOUT_MS);
    expectNoResponse();
    expect(isMatchmakingJoining()).toBe(false);

    answer("matchmaking_join", { room: { id: "a" } });
    await flush();
    expect(TribeState.getRoom()).toBeUndefined();
  });

  it("the buttons work again after a try while already disconnected", async () => {
    Socket.connected = false;
    joinMatchmaking(0);
    createRoom(true);
    await flush();
    expect(isMatchmakingJoining()).toBe(false);
    expect(isCreatingRoom()).toBe(false);
  });

  it("joining a room without an answer disconnects", async () => {
    TribeState.setIsJoiningRoom(true);
    joinRoom("abcdef");
    await vi.advanceTimersByTimeAsync(REQUEST_TIMEOUT_MS);
    expectNoResponse();
    expect(TribeState.getIsJoiningRoom()).toBe(false);
  });

  it("creating a room waits for the answer, refused or not", async () => {
    createRoom(true);
    createRoom(true);
    expect(sent.filter((it) => it.event === "room_create")).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(REQUEST_TIMEOUT_MS - 1);
    expect(isCreatingRoom()).toBe(true);
    answer("room_create", { status: "failed" });
    await flush();
    expect(isCreatingRoom()).toBe(false);
    expect(Socket.disconnect).not.toHaveBeenCalled();
  });

  it("creating a room without an answer disconnects", async () => {
    createRoom(true);
    await vi.advanceTimersByTimeAsync(REQUEST_TIMEOUT_MS);
    expectNoResponse();
    expect(isCreatingRoom()).toBe(false);
  });

  it("connecting without an answer offers to reconnect", async () => {
    fire("connect");
    await flush();
    expect(sent.at(-1)?.event).toBe("system_version_check");
    await vi.advanceTimersByTimeAsync(REQUEST_TIMEOUT_MS);
    expectNoResponse();
  });

  it("connecting without a clock answer offers to reconnect", async () => {
    fire("connect");
    await flush();
    answer("system_version_check", { status: "ok" });
    await flush();
    expect(sent.at(-1)?.event).toBe("system_time");
    await vi.advanceTimersByTimeAsync(REQUEST_TIMEOUT_MS);
    expectNoResponse();
  });
});
