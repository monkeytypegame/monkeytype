import { importPKCS8, SignJWT, type CryptoKey } from "jose";

type TicketUser = {
  name: string;
  discordId?: string;
  discordAvatar?: string;
};

const ALG = "Ed25519";

let cachedKey: { pem: string; key: Promise<CryptoKey> } | undefined;

function getSigningKey(): Promise<CryptoKey> | undefined {
  // PKCS8 PEM; "\n" escapes allowed so it fits on one env line
  const pem = process.env["TRIBE_TICKET_PRIVATE_KEY"]?.replace(/\\n/g, "\n");
  if (pem === undefined || pem.trim() === "") return undefined;

  if (cachedKey?.pem !== pem) {
    cachedKey = { pem, key: importPKCS8(pem, ALG) };
  }
  return cachedKey.key;
}

/**
 * Signs the identity a tribe server trusts: Ed25519 with
 * TRIBE_TICKET_PRIVATE_KEY (the tribe server holds only the public key),
 * audience "tribe", valid 24h. Undefined when the key isn't set.
 */
export async function signTribeTicket(
  uid: string,
  user: TicketUser,
): Promise<string | undefined> {
  const key = getSigningKey();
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
    .sign(await key);
}
