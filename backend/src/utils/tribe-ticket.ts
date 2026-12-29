import { importPKCS8, SignJWT, type CryptoKey } from "jose";
import Logger from "./logger";
import { isDevEnvironment } from "./misc";

type TicketUser = {
  name: string;
  discordId?: string;
  discordAvatar?: string;
  banned?: boolean;
};

const ALG = "ES384";

/**
 * Dev-only signing key, used when MODE=dev and TRIBE_TICKET_PRIVATE_KEY is
 * unset. Public, so never trusted outside dev: the tribe server accepts its
 * public key only when it isn't in production.
 */
const DEV_PRIVATE_KEY = `-----BEGIN PRIVATE KEY-----
MIG2AgEAMBAGByqGSM49AgEGBSuBBAAiBIGeMIGbAgEBBDD1dx3ILI09M5b4XXnG
SzO7tkl2Q12W4KMmkdlBAoxOAMYUPGerieI83NCyHT0VTwShZANiAARoFAds18L/
P1QI3sj65xQy7/SD3JAy0NISmXq6hP8HiqikKc9gWTCAX4f5vip5znQ4bXe7jjK/
9ajd2STsWoTHDpjq5fkV3mDcmHx1e5jQ2NxZmzsGr8UIfldwaEgykuQ=
-----END PRIVATE KEY-----`;

let cachedKey: { pem: string; key: Promise<CryptoKey | undefined> } | undefined;

async function importKey(pem: string): Promise<CryptoKey | undefined> {
  try {
    return await importPKCS8(pem, ALG);
  } catch (e) {
    Logger.error(
      `TRIBE_TICKET_PRIVATE_KEY is not a P-384 PKCS8 key, no tribe tickets: ${(e as Error).message}`,
    );
    return undefined;
  }
}

async function getSigningKey(): Promise<CryptoKey | undefined> {
  // PKCS8 PEM; "\n" escapes allowed so it fits on one env line
  const configured = process.env["TRIBE_TICKET_PRIVATE_KEY"]?.replace(
    /\\n/g,
    "\n",
  );
  const pem =
    configured !== undefined && configured.trim() !== ""
      ? configured
      : isDevEnvironment()
        ? DEV_PRIVATE_KEY
        : undefined;
  if (pem === undefined) return undefined;

  if (cachedKey?.pem !== pem) {
    cachedKey = { pem, key: importKey(pem) };
  }
  return cachedKey.key;
}

/**
 * Signs the identity a tribe server trusts: ES384 (P-384) with
 * TRIBE_TICKET_PRIVATE_KEY (the tribe server holds only the public key),
 * audience "tribe", valid 24h. Undefined when the user is banned, or the key
 * isn't set or is invalid, so user data never fails because of it.
 */
export async function signTribeTicket(
  uid: string,
  user: TicketUser,
): Promise<string | undefined> {
  if (user.banned === true) return undefined;

  const key = await getSigningKey();
  if (key === undefined) return undefined;

  const hasDiscord =
    user.discordId !== undefined && user.discordAvatar !== undefined;

  return new SignJWT({
    name: user.name,
    ...(hasDiscord && {
      discordId: user.discordId,
      discordAvatar: user.discordAvatar,
    }),
  })
    .setProtectedHeader({ alg: ALG })
    .setSubject(uid)
    .setAudience("tribe")
    .setIssuedAt()
    .setExpirationTime("24h")
    .sign(key);
}

/**
 * Signs an admin's ticket for the tribe server's admin API, with the same key
 * but its own audience: a player's ticket is never good for it. Short lived,
 * since whoever has it can kick players. The caller checks they're an admin.
 */
export async function signTribeAdminTicket(
  uid: string,
  name: string,
): Promise<string | undefined> {
  const key = await getSigningKey();
  if (key === undefined) return undefined;

  return new SignJWT({ name })
    .setProtectedHeader({ alg: ALG })
    .setSubject(uid)
    .setAudience("tribe-admin")
    .setIssuedAt()
    .setExpirationTime("5m")
    .sign(key);
}
