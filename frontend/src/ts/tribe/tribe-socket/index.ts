import { isDevEnvironment } from "../../utils/env";
import RoomRoutes from "./routes/room";
import SystemRoutes from "./routes/system";
import DevRoutes from "./routes/dev";
import MatchmakingRoutes from "./routes/matchmaking";
import Socket from "./socket";
import { getReconnectToken } from "../reconnect-token";

type HandshakeAuth = { ticket?: string; reconnectToken?: string };

/**
 * The handshake auth: the ticket, or nothing (a guest) when it fails, and the
 * admission queue's reconnect token when this tab has one.
 */
async function authFor(
  getTicket: () => Promise<string | undefined>,
): Promise<HandshakeAuth> {
  const auth: HandshakeAuth = {};
  try {
    const ticket = await getTicket();
    if (ticket !== undefined) auth.ticket = ticket;
  } catch {
    // a guest
  }
  const reconnectToken = getReconnectToken();
  if (reconnectToken !== undefined) auth.reconnectToken = reconnectToken;
  return auth;
}

/**
 * The signed-in player's ticket, asked for on every connect (in the
 * handshake auth, out of the url). The server names the player from it, or
 * as a guest without one.
 */
function setTicket(getTicket: () => Promise<string | undefined>): void {
  Socket.auth = async (callback) => {
    callback(await authFor(getTicket));
  };
}

function connect(): void {
  Socket.connect();
}

function disconnect(): void {
  Socket.disconnect();
}

function getId(): string {
  return Socket.id;
}

export default {
  in: {
    room: RoomRoutes.in,
    system: SystemRoutes.in,
  },
  out: {
    room: RoomRoutes.out,
    matchmaking: MatchmakingRoutes.out,
    system: SystemRoutes.out,
    ...(isDevEnvironment()
      ? {
          dev: DevRoutes.out,
        }
      : {}),
  },
  setTicket,
  connect,
  getId,
  disconnect,
  ...(isDevEnvironment() ? { socket: Socket } : {}),
};
