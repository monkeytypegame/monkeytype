import type { Socket } from "socket.io-client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  getSimulatedPing,
  installSimulatedPing,
  setSimulatedPing,
} from "../../src/ts/tribe/tribe-socket/simulated-ping";

function fakeSocket(): {
  socket: Socket;
  sent: unknown[][];
  received: unknown[];
  receive: (packet: unknown) => void;
} {
  const sent: unknown[][] = [];
  const received: unknown[] = [];
  const raw = {
    emit: (...args: unknown[]) => {
      sent.push(args);
      return raw;
    },
    onpacket: (packet: unknown) => {
      received.push(packet);
    },
  };
  const socket = raw as unknown as Socket;
  installSimulatedPing(socket);
  return {
    socket,
    sent,
    received,
    receive: (packet) =>
      (raw as { onpacket: (p: unknown) => void }).onpacket(packet),
  };
}

describe("simulated ping", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    setSimulatedPing(0);
    vi.useRealTimers();
  });

  it("passes messages straight through without a ping", () => {
    const { socket, sent, received, receive } = fakeSocket();
    socket.emit("a", 1);
    receive("p");
    expect(sent).toEqual([["a", 1]]);
    expect(received).toEqual(["p"]);
  });

  it("delays each direction by half the ping", () => {
    setSimulatedPing(200);
    const { socket, sent, received, receive } = fakeSocket();
    socket.emit("a", 1);
    receive("p");
    vi.advanceTimersByTime(99);
    expect(sent).toEqual([]);
    expect(received).toEqual([]);
    vi.advanceTimersByTime(1);
    expect(sent).toEqual([["a", 1]]);
    expect(received).toEqual(["p"]);
  });

  it("keeps the order with jitter", () => {
    setSimulatedPing(100, 100);
    const random = vi.spyOn(Math, "random");
    // first message 100ms late, the second only 0ms
    random.mockReturnValueOnce(1).mockReturnValueOnce(0);
    const { socket, sent } = fakeSocket();
    socket.emit("first");
    socket.emit("second");
    vi.advanceTimersByTime(1000);
    expect(sent).toEqual([["first"], ["second"]]);
    random.mockRestore();
  });

  it("is kept per tab", () => {
    setSimulatedPing(150, 20);
    expect(getSimulatedPing()).toEqual({ ms: 150, jitter: 20 });
    expect(sessionStorage.getItem("tribeSimulatedPing")).toBe(
      JSON.stringify({ ms: 150, jitter: 20 }),
    );
    setSimulatedPing(0);
    expect(sessionStorage.getItem("tribeSimulatedPing")).toBeNull();
  });
});
