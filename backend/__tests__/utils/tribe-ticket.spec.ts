import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { jwtVerify, type JWTPayload, type JWTHeaderParameters } from "jose";
import { signTribeTicket } from "../../src/utils/tribe-ticket";

const key = "test-tribe-key";

async function verify(
  ticket: string | undefined,
): Promise<{ payload: JWTPayload; protectedHeader: JWTHeaderParameters }> {
  if (ticket === undefined) throw new Error("no ticket");
  const { payload, protectedHeader } = await jwtVerify(
    ticket,
    new TextEncoder().encode(key),
    { audience: "tribe", algorithms: ["HS256"] },
  );
  return { payload, protectedHeader };
}

describe("signTribeTicket", () => {
  beforeEach(() => {
    vi.stubEnv("TRIBE_TICKET_KEY", key);
  });
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("signs name, uid and the discord pair for 24h", async () => {
    const ticket = await signTribeTicket("uid1", {
      name: "Bob",
      discordId: "123456789012345678",
      discordAvatar: "a".repeat(32),
    });

    const { payload, protectedHeader } = await verify(ticket);
    expect(protectedHeader.alg).toBe("HS256");
    expect(payload).toMatchObject({
      sub: "uid1",
      aud: "tribe",
      name: "Bob",
      discordId: "123456789012345678",
      discordAvatar: "a".repeat(32),
    });
    expect((payload.exp ?? 0) - (payload.iat ?? 0)).toBe(24 * 60 * 60);
  });

  it("leaves out half a discord pair", async () => {
    const ticket = await signTribeTicket("uid1", {
      name: "Bob",
      discordId: "123456789012345678",
    });

    const { payload } = await verify(ticket);
    expect(payload).not.toHaveProperty("discordId");
    expect(payload).not.toHaveProperty("discordAvatar");
  });

  it("returns undefined without a key", async () => {
    vi.stubEnv("TRIBE_TICKET_KEY", "");
    await expect(signTribeTicket("uid1", { name: "Bob" })).resolves.toBe(
      undefined,
    );
  });

  it("does not verify with another key", async () => {
    const ticket = await signTribeTicket("uid1", { name: "Bob" });
    expect(ticket).toEqual(expect.any(String));
    await expect(
      jwtVerify(ticket as string, new TextEncoder().encode("other"), {
        audience: "tribe",
        algorithms: ["HS256"],
      }),
    ).rejects.toThrow("signature verification failed");
  });
});
