import { importPKCS8, SignJWT, type CryptoKey } from "jose";
import Logger from "./logger";

type TicketUser = {
  name: string;
  discordId?: string;
  discordAvatar?: string;
};

const ALG = "ES384";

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
  const pem = process.env["TRIBE_TICKET_PRIVATE_KEY"]?.replace(/\\n/g, "\n");
  if (pem === undefined || pem.trim() === "") {
    return undefined;
  }

  if (cachedKey?.pem !== pem) {
    cachedKey = { pem, key: importKey(pem) };
  }
  return cachedKey.key;
}

/**
 * Signs the identity a tribe server trusts: ES384 (P-384) with
 * TRIBE_TICKET_PRIVATE_KEY (the tribe server holds only the public key),
 * audience "tribe", valid 24h. Undefined when the key isn't set or is
 * invalid, so user data never fails because of it.
 */
export async function signTribeTicket(
  uid: string,
  user: TicketUser,
): Promise<string | undefined> {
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
