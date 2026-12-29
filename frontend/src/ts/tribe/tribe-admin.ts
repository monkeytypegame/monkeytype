import { z } from "zod";

import Ape from "../ape";
import { getUserId } from "../auth/state";
import { tribeServerUrl } from "./tribe-socket/socket";
import { RoomState } from "./types";

/**
 * The tribe server's admin API (src/server/admin.ts there): plain requests
 * with an admin ticket from our backend, which it only gives to admins.
 */

const PlayerSchema = z.object({
  id: z.string(),
  name: z.string(),
  isGuest: z.boolean(),
  isLeader: z.boolean(),
  isSpectating: z.boolean(),
  /** waiting for a place on the server */
  isQueued: z.boolean(),
  connectedAt: z.number(),
});
export type AdminPlayer = z.infer<typeof PlayerSchema>;

const RoomSchema = z.object({
  id: z.string(),
  name: z.string(),
  type: z.enum(["custom", "mm"]),
  isPrivate: z.boolean(),
  state: z.string().transform((it) => it as RoomState),
  players: z.array(PlayerSchema),
});
export type AdminRoom = z.infer<typeof RoomSchema>;

const OverviewSchema = z.object({
  /** the server's clock */
  now: z.number(),
  rooms: z.array(RoomSchema),
  roomless: z.array(PlayerSchema),
});
export type AdminOverview = z.infer<typeof OverviewSchema>;

const ErrorSchema = z.object({ message: z.string() });

export type AdminAction =
  | { path: "kick"; body: { userId: string } }
  | { path: "chat"; body: { roomId: string; message: string } }
  | { path: "close-room"; body: { roomId: string } };

// tickets last 5 minutes
const TICKET_REFRESH_MS = 4 * 60 * 1000;
const REQUEST_TIMEOUT_MS = 10_000;

/** Our backend gave no ticket: 403 if the player isn't an admin. */
export class AdminTicketError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "AdminTicketError";
    this.status = status;
  }
}

// signing out doesn't reload the page: only ever for the user it was made for
let cached: { ticket: string; at: number; userId: string | null } | undefined;

/** Throws an Error with a message for the admin. */
export async function getAdminTicket(): Promise<string> {
  const userId = getUserId();
  if (cached?.userId === userId && Date.now() - cached.at < TICKET_REFRESH_MS) {
    return cached.ticket;
  }
  cached = undefined;
  const response = await Ape.admin.getTribeTicket();
  if (response.status !== 200) {
    throw new AdminTicketError(response.body.message, response.status);
  }
  const { ticket } = response.body.data;
  // someone else signed in meanwhile
  if (getUserId() !== userId) {
    throw new AdminTicketError("Signed out meanwhile", 401);
  }
  cached = { ticket, at: Date.now(), userId };
  return ticket;
}

async function request(path: string, body?: object): Promise<unknown> {
  const ticket = await getAdminTicket();
  let response: Response;
  try {
    response = await fetch(`${tribeServerUrl}/admin/${path}`, {
      method: body === undefined ? "GET" : "POST",
      headers: {
        Authorization: `Bearer ${ticket}`,
        ...(body === undefined ? {} : { "Content-Type": "application/json" }),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
  } catch (e) {
    // only ever read by admins: the browser's own words help
    throw new Error(`Couldn't reach the tribe server (${String(e)})`);
  }
  const data = (await response.json().catch(() => undefined)) as unknown;
  if (response.ok) return data;
  // the next request gets a new one
  if (response.status === 401) cached = undefined;
  const error = ErrorSchema.safeParse(data);
  throw new Error(
    error.success
      ? error.data.message
      : `The tribe server answered with ${response.status}`,
  );
}

/** Throws an Error with a message for the admin. */
export async function getOverview(): Promise<AdminOverview> {
  const overview = OverviewSchema.safeParse(await request("overview"));
  if (!overview.success) {
    throw new Error("The tribe server and this page don't match versions");
  }
  return overview.data;
}

/** Throws an Error with a message for the admin. */
export async function runAction(action: AdminAction): Promise<void> {
  await request(action.path, action.body);
}

/** The rooms with a match in their name, code or a player's name. */
export function searchRooms(rooms: AdminRoom[], search: string): AdminRoom[] {
  const text = search.trim().toLowerCase();
  if (text === "") return rooms;
  return rooms.filter(
    (room) =>
      room.name.toLowerCase().includes(text) ||
      room.id.includes(text) ||
      searchPlayers(room.players, search).length > 0,
  );
}

export function searchPlayers(
  players: AdminPlayer[],
  search: string,
): AdminPlayer[] {
  const text = search.trim().toLowerCase();
  return players.filter((player) => player.name.toLowerCase().includes(text));
}

/** eg. "45s", "12m", "3h 5m" */
export function formatShortDuration(ms: number): string {
  const seconds = Math.max(0, Math.floor(ms / 1000));
  if (seconds < 60) return `${seconds}s`;
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m`;
  return `${Math.floor(minutes / 60)}h ${minutes % 60}m`;
}
