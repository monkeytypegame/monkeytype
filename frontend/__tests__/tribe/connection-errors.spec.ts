import { describe, expect, it } from "vitest";
import {
  describeConnectError,
  describeDisconnect,
} from "../../src/ts/tribe/connection-errors";

describe("tribe connection errors", () => {
  it("words socket.io's disconnect reasons", () => {
    expect(describeDisconnect("transport close", true)).toBe(
      "The connection to the tribe server was lost. It might be restarting, or your connection dropped.",
    );
    expect(describeDisconnect("ping timeout", true)).toBe(
      "The tribe server stopped responding.",
    );
  });

  it("words a server that can't be reached", () => {
    for (const message of ["xhr poll error", "websocket error", "timeout"]) {
      expect(describeConnectError(message, true)).toBe(
        "Couldn't reach the tribe server. It might be down or restarting, try again in a moment.",
      );
    }
  });

  it("says when the player is offline", () => {
    const offline = "You seem to be offline. Check your internet connection.";
    expect(describeDisconnect("transport close", false)).toBe(offline);
    expect(describeConnectError("xhr poll error", false)).toBe(offline);
  });

  it("passes other messages through (eg. the server's)", () => {
    expect(describeDisconnect("something new", true)).toBe("something new");
    expect(describeConnectError("Invalid ticket", true)).toBe("Invalid ticket");
  });
});
