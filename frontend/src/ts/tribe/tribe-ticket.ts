import Ape from "../ape";
import { getUserData } from "../queries/user";

/** Refetch when the ticket expires sooner than this. */
const EXPIRY_MARGIN_MS = 60_000;

type TicketClaims = {
  exp?: number;
  name?: string;
  discordId?: string;
  discordAvatar?: string;
};

/** The newest ticket from the refresh endpoint, newer than user data's. */
let refreshed: string | undefined;

function decodeClaims(ticket: string): TicketClaims | undefined {
  const payload = ticket.split(".")[1];
  if (payload === undefined) return undefined;
  try {
    const json = atob(payload.replace(/-/g, "+").replace(/_/g, "/"));
    return JSON.parse(json) as TicketClaims;
  } catch {
    return undefined;
  }
}

/** Unexpired, and still names the player as they are now. */
function isUsable(
  ticket: string,
  user: { name: string; discordId?: string; discordAvatar?: string },
): boolean {
  const claims = decodeClaims(ticket);
  if (claims?.exp === undefined) return false;
  if (claims.exp * 1000 - Date.now() < EXPIRY_MARGIN_MS) return false;

  const hasDiscord =
    user.discordId !== undefined && user.discordAvatar !== undefined;
  return (
    claims.name === user.name &&
    claims.discordId === (hasDiscord ? user.discordId : undefined) &&
    claims.discordAvatar === (hasDiscord ? user.discordAvatar : undefined)
  );
}

/**
 * The ticket to connect to tribe with: user data's, else a fresh one when
 * it's about to expire or the name or discord link changed since. Undefined
 * when signed out or the backend issues none: the player connects as a guest.
 */
export async function getTribeTicket(): Promise<string | undefined> {
  const user = getUserData();
  // no ticket in user data: the backend issues none
  if (user?.tribeTicket === undefined) return undefined;

  for (const ticket of [refreshed, user.tribeTicket]) {
    if (ticket !== undefined && isUsable(ticket, user)) return ticket;
  }

  const response = await Ape.users.getTribeTicket();
  if (response.status !== 200) return undefined;
  refreshed = response.body.data.ticket;
  return refreshed;
}
