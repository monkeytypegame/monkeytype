import { SignJWT } from "jose";

type TicketUser = {
  name: string;
  discordId?: string;
  discordAvatar?: string;
};

/**
 * Signs the identity a tribe server trusts: HS256 with TRIBE_TICKET_KEY,
 * audience "tribe", valid 24h. Undefined when the key isn't set.
 */
export async function signTribeTicket(
  uid: string,
  user: TicketUser,
): Promise<string | undefined> {
  const key = process.env["TRIBE_TICKET_KEY"];
  if (key === undefined || key === "") return undefined;

  const hasDiscord =
    user.discordId !== undefined && user.discordAvatar !== undefined;

  return new SignJWT({
    name: user.name,
    ...(hasDiscord && {
      discordId: user.discordId,
      discordAvatar: user.discordAvatar,
    }),
  })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(uid)
    .setAudience("tribe")
    .setIssuedAt()
    .setExpirationTime("24h")
    .sign(new TextEncoder().encode(key));
}
