import Socket from "../socket";
import * as TribeTypes from "../../types";

async function queues(): Promise<{ queues: TribeTypes.MatchmakingQueue[] }> {
  return new Promise((resolve) => {
    Socket.emit(
      "matchmaking_queues",
      (res: { queues: TribeTypes.MatchmakingQueue[] }) => {
        resolve(res);
      },
    );
  });
}

async function join(queue: number): Promise<TribeTypes.MatchmakingJoin> {
  return new Promise((resolve) => {
    Socket.emit(
      "matchmaking_join",
      { queue },
      (res: TribeTypes.MatchmakingJoin) => {
        resolve(res);
      },
    );
  });
}

export default {
  out: {
    queues,
    join,
  },
};
