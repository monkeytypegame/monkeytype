import { isDevEnvironment } from "../../utils/env";
import RoomRoutes from "./routes/room";
import SystemRoutes from "./routes/system";
import UserRoutes from "./routes/user";
import DevRoutes from "./routes/dev";
import MatchmakingRoutes from "./routes/matchmaking";
import Socket from "./socket";

/** Who connects next: a name, and a signed-in player's discord avatar. */
function setIdentity(identity: {
  name: string;
  discordId?: string;
  discordAvatar?: string;
}): void {
  const query: Record<string, string> = { name: identity.name };
  if (
    identity.discordId !== undefined &&
    identity.discordAvatar !== undefined
  ) {
    query["discordId"] = identity.discordId;
    query["discordAvatar"] = identity.discordAvatar;
  }
  Socket.io.opts.query = query;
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
