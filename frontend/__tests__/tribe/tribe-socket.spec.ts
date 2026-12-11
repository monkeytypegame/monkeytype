import { describe, expect, it } from "vitest";

import TribeSocket from "../../src/ts/tribe/tribe-socket";
import Socket from "../../src/ts/tribe/tribe-socket/socket";

/** What the next handshake sends as auth. */
async function nextAuth(): Promise<unknown> {
  const auth = Socket.auth;
  if (typeof auth !== "function") throw new Error("auth is not a function");
  return new Promise((resolve) => {
    void auth(resolve);
  });
}

describe("TribeSocket.setIdentity", () => {
  it("connects with the name, and the ticket in the handshake auth", async () => {
    TribeSocket.setIdentity({
      name: "miodec",
      getTicket: async () => "the.signed.ticket",
    });

    expect(Socket.io.opts.query).toEqual({ name: "miodec" });
    await expect(nextAuth()).resolves.toEqual({ ticket: "the.signed.ticket" });
  });

  it("asks for the ticket again on every connect", async () => {
    let calls = 0;
    TribeSocket.setIdentity({
      name: "miodec",
      getTicket: async () => `ticket${++calls}`,
    });

    await expect(nextAuth()).resolves.toEqual({ ticket: "ticket1" });
    await expect(nextAuth()).resolves.toEqual({ ticket: "ticket2" });
  });

  it("connects as a guest without a ticket, or when getting one fails", async () => {
    TribeSocket.setIdentity({
      name: "Guest",
      getTicket: async () => undefined,
    });
    await expect(nextAuth()).resolves.toEqual({});

    TribeSocket.setIdentity({
      name: "Guest",
      getTicket: async () => {
        throw new Error("offline");
      },
    });
    await expect(nextAuth()).resolves.toEqual({});
  });
});
