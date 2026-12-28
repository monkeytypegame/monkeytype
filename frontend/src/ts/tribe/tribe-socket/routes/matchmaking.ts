import { request } from "../request";
import * as TribeTypes from "../../types";

async function queues(): Promise<{ queues: TribeTypes.MatchmakingQueue[] }> {
  return request("matchmaking_queues");
}

async function join(queue: number): Promise<TribeTypes.MatchmakingJoin> {
  return request("matchmaking_join", { queue });
}

export default {
  out: {
    queues,
    join,
  },
};
