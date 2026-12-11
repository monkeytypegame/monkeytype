import { isDevEnvironment } from "../../utils/env";
import RoomRoutes from "./routes/room";
import SystemRoutes from "./routes/system";
import UserRoutes from "./routes/user";
import DevRoutes from "./routes/dev";
import MatchmakingRoutes from "./routes/matchmaking";
import Socket from "./socket";

/** The handshake auth: the ticket, or nothing (a guest) when it fails. */
async function authFor(
  getTicket: () => Promise<string | undefined>,
): Promise<{ ticket?: string }> {
  try {
    const ticket = await getTicket();
    return ticket === undefined ? {} : { ticket };
  } catch {
    return {};
  }
}

/**
 * Who connects next: a guest's name, and the signed-in player's ticket,
 * asked for on every connect (in the handshake auth, out of the url).
 */
function setIdentity(identity: {
  name: string;
  getTicket: () => Promise<string | undefined>;
}): void {
  Socket.io.opts.query = { name: identity.name };
  Socket.auth = async (callback) => {
    callback(await authFor(identity.getTicket));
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
    user: UserRoutes.in,
  },
  out: {
    room: RoomRoutes.out,
    matchmaking: MatchmakingRoutes.out,
    system: SystemRoutes.out,
    user: UserRoutes.out,
    ...(isDevEnvironment()
      ? {
          dev: DevRoutes.out,
        }
      : {}),
  },
  setIdentity,
  connect,
  getId,
  disconnect,
  ...(isDevEnvironment() ? { socket: Socket } : {}),
};
