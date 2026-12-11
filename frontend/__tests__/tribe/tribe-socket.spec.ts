import { describe, expect, it } from "vitest";

import TribeSocket from "../../src/ts/tribe/tribe-socket";
import Socket from "../../src/ts/tribe/tribe-socket/socket";

describe("TribeSocket.setIdentity", () => {
  it("connects with the name and a signed-in player's discord avatar", () => {
    TribeSocket.setIdentity({
      name: "miodec",
      discordId: "123456789012345678",
      discordAvatar: "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
    });

    expect(Socket.io.opts.query).toEqual({
      name: "miodec",
      discordId: "123456789012345678",
      discordAvatar: "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
    });
  });

  it("sends no avatar for a guest, nor a half one", () => {
    TribeSocket.setIdentity({
      name: "miodec",
      discordId: "123456789012345678",
    });
    expect(Socket.io.opts.query).toEqual({ name: "miodec" });

    TribeSocket.setIdentity({ name: "Guest" });
    expect(Socket.io.opts.query).toEqual({ name: "Guest" });
  });
});
