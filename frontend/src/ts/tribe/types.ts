import { ChartData, CustomTextSettings } from "@monkeytype/schemas/results";
import { Config } from "@monkeytype/schemas/configs";
import type { ConfigMetadataEntries } from "../config/metadata";

export type SystemStats = {
  pingStart: number;
  stats: [
    number, // online users
    rooms: {
      mm: [number, number, number, number];
      // players by queue id: in rooms still taking joins, and racing
      mmPlayers?: { waiting: number; racing: number }[];
      custom: [number, number];
    },
    queueLengths: [number, number, number, number],
    version: string,
    // players in a race now (missing from older servers)
    racing?: number,
    // players in a room (missing from older servers)
    inRoom?: number,
    // players waiting in the admission queue (missing from older servers)
    queued?: number,
  ];
};

/** system_queue: whether this connection is in, or its place in line. */
export type SystemQueue =
  // the token lets this tab back in ahead of the line after a drop
  | { admitted: true; reconnectToken: string }
  | {
      admitted: false;
      // 1: next one in
      position: number;
      // players waiting
      size: number;
      // estimated wait, missing until the server has a pace to go on
      etaSeconds?: number;
    };

export type Result = {
  wpm: number;
  raw: number;
  acc: number;
  consistency: number;
  testDuration: number;
  charStats: number[];
  chartData: ChartData;
  resolve: ResultResolve;
};

/**
 * room_result sent: the result, and a hash of the room config the test ran
 * with (hashConfig: the server doesn't rank a result whose config isn't the
 * room's).
 */
export type ResultOut = Result & { configHash: number };

type LoggedInDontSave = {
  login: true;
  bailedOut: boolean;
} & (
  | {
      valid: false;
      invalidReason: string;
    }
  | {
      failed: true;
      failedReason: string;
    }
  // oxlint-disable-next-line no-empty-object-type
  | {}
);

type LoggedInSave = {
  login: true;
  bailedOut: boolean;
} & (
  | {
      saved: true;
      isPb: boolean;
    }
  | {
      saved: false;
      saveFailedMessage: string;
    }
);

type LoggedOut = {
  login: false;
  bailedOut: boolean;
} & (
  | {
      valid: false;
      invalidReason: string;
    }
  | {
      failed: true;
      failedReason: string;
    }
  // oxlint-disable-next-line no-empty-object-type
  | {}
);

export type ResultResolve = LoggedInDontSave | LoggedInSave | LoggedOut;

export type RoomJoin = {
  room: Room;
};

/** A matchmaking queue: preset settings and tribe mode, owned by the server. */
export type MatchmakingQueue = { id: number; name: string };

/**
 * The room's current race, for a player joining mid-race (they spectate it):
 * its seed, its timing once started, each racer's latest position.
 */
export type RaceSnapshot = {
  seed: number;
  timing?: RaceTiming;
  /** userId: [wordIndex, letterIndex, ms] */
  positions: Record<string, PositionOut>;
};

/**
 * The matchmaking room joined (or created): it's in its race countdown, the
 * race's seed and the countdown's current time come with it.
 */
export type MatchmakingJoin = {
  room?: Room;
  seed?: number;
  countdown?: number;
};

export const ROOM_STATE = {
  LOBBY: "LOBBY",
  RACE_INIT: "RACE_INIT",
  RACE_COUNTDOWN: "RACE_COUNTDOWN",
  RACE_ONGOING: "RACE_ONGOING",
  RACE_ONE_FINISHED: "RACE_ONE_FINISHED",
  RACE_AWAITING_RESULTS: "RACE_AWAITING_RESULTS",
  SHOWING_RESULTS: "SHOWING_RESULTS",
  READY_TO_CONTINUE: "READY_TO_CONTINUE",
} as const;

export type RoomState = (typeof ROOM_STATE)[keyof typeof ROOM_STATE];

export const CLIENT_STATE = {
  DISCONNECTED: "DISCONNECTED",
  CONNECTED: "CONNECTED",
  IN_ROOM: "IN_ROOM",
} as const;

export type ClientState = (typeof CLIENT_STATE)[keyof typeof CLIENT_STATE];

export type PublicRoomData = {
  id: string;
  size: number;
  name: string;
  state: RoomState;
  config: RoomConfig;
  tribeMode: TribeMode;
};

export type TribeModeConfig = { firstTo: number; secondsBetweenRace: number };

export type TribeHealthConfig = {
  health: number;
  raceMultiplier: number;
  secondsBetweenRace: number;
};

/** How a room strings races together. A room setting, not part of `RoomConfig`. */
export type TribeMode =
  | { mode: "single" }
  | { mode: "firstTo"; config: TribeModeConfig }
  | { mode: "health"; config: TribeHealthConfig };

/**
 * The match in progress: its members (in health mode, only those still
 * alive) and their wins.
 */
export type RoomMatch = {
  members: string[];
  wins: Record<string, number>;
  // health mode: every member who started the match, eliminated ones at 0
  health?: Record<string, number>;
  // health mode: eliminated members, the first eliminated first (missing
  // from older servers)
  eliminated?: string[];
  // the match's races with final positions so far (missing from older
  // servers)
  races?: number;
};

/** A race's final positions and what they did to the match. */
export type FinalPositionsData = {
  positions: Record<number, { id: string }[]>;
  miniCrowns: MiniCrowns;
  wins: Record<string, number>;
  matchOver: boolean;
  // health mode: health after this race, this race's damage per racer (0 for
  // winners) and the members it eliminated. Empty in the other modes
  health: Record<string, number>;
  damage: Record<string, number>;
  eliminated: string[];
};

export type Room = {
  id: string;
  state: RoomState;
  users: {
    [socketId: string]: User;
  };
  size: number;
  isPrivate: boolean;
  // "mm": a matchmaking room, run by the server (no leader, no chat)
  type?: "custom" | "mm";
  // a matchmaking room's queue
  queue?: number;
  name: string;
  config: RoomConfig;
  tribeMode: TribeMode;
  match?: RoomMatch;
  maxRaw: number;
  maxWpm: number;
  minRaw: number;
  minWpm: number;
  seed: number;
};

type TribeBlockedKeys = {
  [
    K in keyof ConfigMetadataEntries
  ]: "tribeBlocked" extends keyof ConfigMetadataEntries[K]
    ? ConfigMetadataEntries[K]["tribeBlocked"] extends true
      ? K
      : never
    : never;
}[keyof ConfigMetadataEntries];

export type RoomConfig = Pick<Config, TribeBlockedKeys> & {
  customText: CustomTextSettings;
};

export type UserProgressOut = {
  wpm: number;
  raw: number;
  acc: number;
  progress: number;
  afk: boolean;
};

export type UserProgress = {
  wpm: number;
  raw: number;
  acc: number;
  progress: number;
  wpmProgress: number;
  afk: boolean;
};

/** [wordIndex, letterIndex, ms since the race started, server clock] */
export type PositionOut = [number, number, number];

/** a player's position: [socket id, wordIndex, letterIndex, ms] */
export type PlayerPosition = [string, number, number, number];

/**
 * room_race_tick sent: what changed since the last tick, the position when
 * it moved, the stats when they were just computed.
 */
export type RaceTickOut = {
  p?: PositionOut;
  s?: UserProgressOut;
  /** a mistake was made since the last tick */
  e?: true;
};

/** The room's wpm and raw range, for the bars of time based races. */
export type RoomWpmRange = {
  maxWpm: number;
  minWpm: number;
  maxRaw: number;
  minRaw: number;
};

// quick chats: fixed messages sent with keys 1-4, by the race's phase.
// "finished": finished while others still race (only those done racing and
// spectators see it), "race": the race is over and the match goes on,
// "match": the match (or single race) is over
export type QuickChatSet = "countdown" | "finished" | "race" | "match";

export type QuickChatOut = { set: QuickChatSet; index: number };

export type QuickChatIn = QuickChatOut & { userId: string };

/**
 * room_race_tick received: the players whose position or stats changed
 * since the server's last tick, by their key (User), and the room's range
 * when it changed.
 */
export type RaceTickIn = {
  users: Record<
    string,
    {
      p?: PositionOut;
      s?: UserProgress;
      /** they made a mistake since the last tick */
      e?: true;
    }
  >;
  room?: RoomWpmRange;
};

/** sent when the race starts: the shared clock and the update rates */
export type RaceTiming = {
  /** server Date.now() when the race started */
  startedAt: number;
  /** ms between position updates */
  updateRate: number;
  /** ms between stats updates */
  statsRate: number;
};

export type User = {
  id: string;
  /** the user in race ticks, unique in the room */
  key: string;
  isLeader?: boolean;
  name: string;
  // a signed-in player's discord avatar (both or neither)
  discordId?: string;
  discordAvatar?: string;
  isReady?: boolean;
  result?: Result;
  progress?: UserProgress;
  isFinished?: boolean;
  isTyping?: boolean;
  isSpectating?: boolean;
  isChatting?: boolean;
  // set for match members while a match is in progress or just ended
  wins?: number;
  // health mode, set the same way as wins
  health?: number;
};

export type MiniCrowns = {
  raw: string[];
  wpm: string[];
  acc: string[];
  consistency: string[];
};
