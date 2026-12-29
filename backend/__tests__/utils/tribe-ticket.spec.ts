import {
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import {
  importSPKI,
  exportPKCS8,
  generateKeyPair,
  jwtVerify,
  type CryptoKey,
  type JWTHeaderParameters,
  type JWTPayload,
} from "jose";
import {
  signTribeAdminTicket,
  signTribeTicket,
} from "../../src/utils/tribe-ticket";

// matches DEV_PRIVATE_KEY; the tribe server ships this public key
const DEV_PUBLIC_KEY = `-----BEGIN PUBLIC KEY-----
MHYwEAYHKoZIzj0CAQYFK4EEACIDYgAEaBQHbNfC/z9UCN7I+ucUMu/0g9yQMtDS
Epl6uoT/B4qopCnPYFkwgF+H+b4qec50OG13u44yv/Wo3dkk7FqExw6Y6uX5Fd5g
3Jh8dXuY0NjcWZs7Bq/FCH5XcGhIMpLk
-----END PUBLIC KEY-----`;

let privatePem: string;
let publicKey: CryptoKey;
let otherPublicKey: CryptoKey;

async function verify(
  ticket: string | undefined,
  key: CryptoKey = publicKey,
): Promise<{ payload: JWTPayload; protectedHeader: JWTHeaderParameters }> {
  if (ticket === undefined) throw new Error("no ticket");
  const { payload, protectedHeader } = await jwtVerify(ticket, key, {
    audience: "tribe",
    algorithms: ["ES384"],
  });
  return { payload, protectedHeader };
}

describe("signTribeTicket", () => {
  beforeAll(async () => {
    const pair = await generateKeyPair("ES384", { extractable: true });
    privatePem = await exportPKCS8(pair.privateKey);
    publicKey = pair.publicKey;
    otherPublicKey = (await generateKeyPair("ES384")).publicKey;
  });
  beforeEach(() => {
    vi.stubEnv("TRIBE_TICKET_PRIVATE_KEY", privatePem);
  });
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("signs an admin ticket for 5 minutes, with its own audience", async () => {
    const ticket = await signTribeAdminTicket("uid1", "Bob");
    const { payload } = await jwtVerify(ticket as string, publicKey, {
      audience: "tribe-admin",
    });
    expect(payload).toMatchObject({ sub: "uid1", name: "Bob" });
    expect((payload.exp ?? 0) - (payload.iat ?? 0)).toBe(5 * 60);
    // no good for playing
    await expect(
      jwtVerify(ticket as string, publicKey, { audience: "tribe" }),
    ).rejects.toThrow();
  });

  it("signs nothing for a banned user", async () => {
    await expect(
      signTribeTicket("uid1", { name: "Bob", banned: true }),
    ).resolves.toBeUndefined();
  });

  it("signs name, uid and the discord pair for 24h", async () => {
    const ticket = await signTribeTicket("uid1", {
      name: "Bob",
      discordId: "123456789012345678",
      discordAvatar: "a".repeat(32),
    });

    const { payload, protectedHeader } = await verify(ticket);
    expect(protectedHeader.alg).toBe("ES384");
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

  it("accepts the key on one line with \\n escapes", async () => {
    vi.stubEnv("TRIBE_TICKET_PRIVATE_KEY", privatePem.replace(/\n/g, "\\n"));

    const ticket = await signTribeTicket("uid1", { name: "Bob" });

    await expect(verify(ticket)).resolves.toBeDefined();
  });

  it("returns undefined with a key on another curve", async () => {
    const ed = await generateKeyPair("Ed25519", { extractable: true });
    vi.stubEnv("TRIBE_TICKET_PRIVATE_KEY", await exportPKCS8(ed.privateKey));

    await expect(signTribeTicket("uid1", { name: "Bob" })).resolves.toBe(
      undefined,
    );
  });

  it("returns undefined with a malformed key", async () => {
    vi.stubEnv("TRIBE_TICKET_PRIVATE_KEY", "not a key");

    await expect(signTribeTicket("uid1", { name: "Bob" })).resolves.toBe(
      undefined,
    );
  });

  it("signs with the dev key in dev mode without a key", async () => {
    vi.stubEnv("TRIBE_TICKET_PRIVATE_KEY", "");
    vi.stubEnv("MODE", "dev");

    const ticket = await signTribeTicket("uid1", { name: "Bob" });

    const devPublicKey = await importSPKI(DEV_PUBLIC_KEY, "ES384");
    await expect(verify(ticket, devPublicKey)).resolves.toBeDefined();
  });

  it("prefers the configured key over the dev key in dev mode", async () => {
    vi.stubEnv("MODE", "dev");

    const ticket = await signTribeTicket("uid1", { name: "Bob" });

    await expect(verify(ticket)).resolves.toBeDefined();
  });

  it("returns undefined without a key", async () => {
    vi.stubEnv("MODE", "production");
    vi.stubEnv("TRIBE_TICKET_PRIVATE_KEY", "");
    await expect(signTribeTicket("uid1", { name: "Bob" })).resolves.toBe(
      undefined,
    );
  });

  it("does not verify with another public key", async () => {
    const ticket = await signTribeTicket("uid1", { name: "Bob" });
    expect(ticket).toEqual(expect.any(String));

    await expect(verify(ticket, otherPublicKey)).rejects.toThrow(
      "signature verification failed",
    );
  });
});
