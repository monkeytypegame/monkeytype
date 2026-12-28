import { afterEach, describe, expect, it } from "vitest";

import TribeSocket from "../../src/ts/tribe/tribe-socket";
import Socket from "../../src/ts/tribe/tribe-socket/socket";
import {
  clearReconnectToken,
  setReconnectToken,
} from "../../src/ts/tribe/reconnect-token";

/** What the next handshake sends as auth. */
async function nextAuth(): Promise<unknown> {
  const auth = Socket.auth;
  if (typeof auth !== "function") throw new Error("auth is not a function");
  return new Promise((resolve) => {
    void auth(resolve);
  });
}

describe("TribeSocket.setTicket", () => {
  it("sends the ticket in the handshake auth, and no name", async () => {
    TribeSocket.setTicket(async () => "the.signed.ticket");

    expect(Socket.io.opts.query).toBeUndefined();
    await expect(nextAuth()).resolves.toEqual({ ticket: "the.signed.ticket" });
  });

  it("asks for the ticket again on every connect", async () => {
    let calls = 0;
    TribeSocket.setTicket(async () => `ticket${++calls}`);

    await expect(nextAuth()).resolves.toEqual({ ticket: "ticket1" });
    await expect(nextAuth()).resolves.toEqual({ ticket: "ticket2" });
  });

  it("connects as a guest without a ticket, or when getting one fails", async () => {
    TribeSocket.setTicket(async () => undefined);
    await expect(nextAuth()).resolves.toEqual({});

    TribeSocket.setTicket(async () => {
      throw new Error("offline");
    });
    await expect(nextAuth()).resolves.toEqual({});
  });
});

describe("handshake reconnect token", () => {
  afterEach(() => clearReconnectToken());

  it("sends the latest token with the ticket, on every connect", async () => {
    TribeSocket.setTicket(async () => "ticket");
    setReconnectToken("first");
    setReconnectToken("second");
    await expect(nextAuth()).resolves.toEqual({
      ticket: "ticket",
      reconnectToken: "second",
    });
    await expect(nextAuth()).resolves.toEqual({
      ticket: "ticket",
      reconnectToken: "second",
    });
  });

  it("sends it as a guest, and nothing once cleared", async () => {
    TribeSocket.setTicket(async () => undefined);
    setReconnectToken("token");
    await expect(nextAuth()).resolves.toEqual({ reconnectToken: "token" });

    clearReconnectToken();
    await expect(nextAuth()).resolves.toEqual({});
  });
});
