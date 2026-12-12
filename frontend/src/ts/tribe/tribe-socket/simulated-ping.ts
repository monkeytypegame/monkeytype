import type { Socket } from "socket.io-client";

import { createSignal, untrack } from "solid-js";

/**
 * Dev only: a simulated ping on the tribe socket. Every message out and in
 * (acks included) waits half the ping, plus or minus half the jitter, in
 * order. Per tab (sessionStorage), kept across reloads.
 */
type SimulatedPing = { ms: number; jitter: number };

const KEY = "tribeSimulatedPing";
const NONE: SimulatedPing = { ms: 0, jitter: 0 };

const [ping, setPing] = createSignal(read());

function read(): SimulatedPing {
  try {
    const value = JSON.parse(sessionStorage.getItem(KEY) ?? "null") as unknown;
    if (
      typeof value === "object" &&
      value !== null &&
      "ms" in value &&
      "jitter" in value &&
      typeof value.ms === "number" &&
      typeof value.jitter === "number"
    ) {
      return { ms: value.ms, jitter: value.jitter };
    }
  } catch {
    // a broken value: no ping
  }
  return NONE;
}

/** Sets this tab's simulated round trip (ms), 0 for none. */
export function setSimulatedPing(ms: number, jitter = 0): void {
  const next = { ms: Math.max(0, ms), jitter: Math.max(0, jitter) };
  setPing(next);
  if (next.ms === 0 && next.jitter === 0) sessionStorage.removeItem(KEY);
  else sessionStorage.setItem(KEY, JSON.stringify(next));
}

/** This tab's simulated ping, reactive. */
export function getSimulatedPing(): SimulatedPing {
  return { ...ping() };
}

/** One direction's delay: half the round trip. */
function oneWay(): number {
  const { ms, jitter } = untrack(ping);
  return Math.max(0, ms / 2 + ((Math.random() - 0.5) * jitter) / 2);
}

/** Runs callbacks after a one way delay, never before an earlier one. */
function createDelayQueue(): (run: () => void) => void {
  let last = 0;
  return (run) => {
    const now = performance.now();
    // socket calls can run in effects: they mustn't track the ping
    const { ms, jitter } = untrack(ping);
    if (ms === 0 && jitter === 0 && last <= now) {
      run();
      return;
    }
    const at = Math.max(last, now + oneWay());
    last = at;
    setTimeout(run, at - now);
  };
}

/** Delays the socket's messages out (emit) and in (its packet handler). */
export function installSimulatedPing(socket: Socket): void {
  const out = createDelayQueue();
  const incoming = createDelayQueue();

  const emit = socket.emit.bind(socket);
  socket.emit = ((...args: Parameters<typeof emit>) => {
    out(() => emit(...args));
    return socket;
  }) as typeof socket.emit;

  // socket.io's internal entry for every packet from the server
  const internal = socket as unknown as {
    onpacket: (packet: unknown) => void;
  };
  const onpacket = internal.onpacket.bind(socket);
  internal.onpacket = (packet) => incoming(() => onpacket(packet));
}
