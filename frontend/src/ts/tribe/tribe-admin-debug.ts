import { getMatchText, getModifierTexts, getTestText } from "./public-rooms";
import { ROOM_STATE } from "./types";
import { formatShortDuration, type AdminRoomDebug } from "./tribe-admin";

type DebugPlayer = AdminRoomDebug["players"][number];

// the first match counts: most browsers also name the ones they're based on
const browsers: [RegExp, string][] = [
  [/Edg\w*\/(\d+)/, "Edge"],
  [/OPR\/(\d+)/, "Opera"],
  [/(?:Firefox|FxiOS)\/(\d+)/, "Firefox"],
  [/(?:Chrome|CriOS)\/(\d+)/, "Chrome"],
  [/Version\/(\d+).*Safari/, "Safari"],
];
const systems: [RegExp, string][] = [
  [/iPhone|iPad/, "iOS"],
  [/Android/, "Android"],
  [/Windows/, "Windows"],
  [/Mac OS X/, "macOS"],
  [/CrOS/, "ChromeOS"],
  [/Linux/, "Linux"],
];

/** eg. "Firefox 140, Windows" */
export function getBrowserText(userAgent: string | undefined): string {
  if (userAgent === undefined) return "unknown";
  const parts: string[] = [];
  for (const [regex, name] of browsers) {
    const version = regex.exec(userAgent)?.[1];
    if (version === undefined) continue;
    parts.push(`${name} ${version}`);
    break;
  }
  const system = systems.find(([regex]) => regex.test(userAgent))?.[1];
  if (system !== undefined) parts.push(system);
  return parts.length > 0 ? parts.join(", ") : "unknown";
}

export function getPingText(player: DebugPlayer): string {
  if (player.roundTrip === undefined) return "-";
  const { last, worst } = player.roundTrip;
  return `${last} ms (worst ${worst})`;
}

export function getProgressText(player: DebugPlayer): string {
  if (player.progress === undefined) return "-";
  const { wpm, acc, progress } = player.progress;
  return `${Math.round(progress)}% · ${Math.round(wpm)} wpm · ${Math.round(acc)}%`;
}

/** How long ago they last sent something about the race. */
export function getLastUpdateText(player: DebugPlayer, now: number): string {
  if (player.lastTickAt === undefined) return "-";
  return `${(Math.max(0, now - player.lastTickAt) / 1000).toFixed(1)}s ago`;
}

/** The race's own numbers, eg. "12.0s in · ticks every 100 ms · ..." */
export function getRaceText(room: AdminRoomDebug): string {
  const { race } = room;
  if (race === undefined) return "";
  const texts = [
    `${((room.now - race.startedAt) / 1000).toFixed(1)}s in`,
    `ticks every ${race.updateRate} ms`,
    `stats every ${race.statsRate} ms`,
  ];
  if (race.wpm !== undefined) texts.push(`wpm ${race.wpm.join("-")}`);
  if (race.raw !== undefined) texts.push(`raw ${race.raw.join("-")}`);
  return texts.join(" · ");
}

function getTickText({ tick, progress }: DebugPlayer): string {
  if (tick === undefined) return "";
  const [word, letter, ms] = tick.position ?? [];
  return [
    `key ${tick.key}`,
    `${tick.count} ticks`,
    `${tick.mistakeCount} with a mistake`,
    tick.position === undefined
      ? "no caret yet"
      : `caret word ${word} letter ${letter} at ${ms} ms`,
    `raw ${tick.raw ?? "-"}`,
    `wpm ${progress?.wpm ?? "-"}`,
    `afk ${tick.afk ?? "-"}`,
  ].join(", ");
}

/** The players with a result, and the ones the room still waits for. */
export function getResultPlayers(room: AdminRoomDebug): DebugPlayer[] {
  const isWaiting = room.state === ROOM_STATE.RACE_AWAITING_RESULTS;
  return room.players.filter(
    (it) =>
      it.result !== undefined ||
      (isWaiting && (it.status === "racing" || it.status === "afk")),
  );
}

/** Whether a result counted and was saved, and why not. */
export function getResultNote({ result }: DebugPlayer): string {
  if (result === undefined) return "not in yet";
  const { resolve } = result;
  const notes: string[] = [];
  if ("valid" in resolve && !resolve.valid) {
    notes.push(`invalid: ${resolve.invalidReason}`);
  } else if ("failed" in resolve && resolve.failed) {
    notes.push(`failed: ${resolve.failedReason}`);
  } else if ("saved" in resolve) {
    notes.push(
      !resolve.saved
        ? `save failed: ${resolve.saveFailedMessage}`
        : resolve.isPb
          ? "saved, new pb"
          : "saved",
    );
  } else {
    notes.push(resolve.login ? "not saved" : "not saved, signed out");
  }
  if (resolve.bailedOut) notes.push("bailed out");
  return notes.join(", ");
}

function getResultText(player: DebugPlayer): string {
  const { result } = player;
  if (result === undefined) return getResultNote(player);
  return [
    result.place === undefined ? "no place" : `place ${result.place}`,
    `${result.wpm} wpm`,
    `raw ${result.raw}`,
    `acc ${result.acc}`,
    `consistency ${result.consistency}`,
    `${result.testDuration}s`,
    `chars ${result.charStats.join("/")}`,
    getResultNote(player),
  ].join(", ");
}

function getTimerText({ timers }: AdminRoomDebug): string {
  const running = [
    timers.countdown !== undefined && `race starts in ${timers.countdown}s`,
    timers.ready !== undefined && `ready timer ${timers.ready}s`,
    timers.finish !== undefined && `race ends in ${timers.finish}s`,
    timers.isEndingLastRacer && "ending the last racer's test",
  ].filter((it) => it !== false);
  return running.length > 0 ? running.join(", ") : "none";
}

/** The room in short, as labels and values. */
export function getRoomFacts(room: AdminRoomDebug): [string, string][] {
  const { config } = room;
  const facts: [string, string][] = [
    [
      "state",
      `${room.state} for ${formatShortDuration(room.now - room.stateSince)}${room.isChangingState ? ", changing" : ""}`,
    ],
    ["timers", getTimerText(room)],
    ["room age", formatShortDuration(room.now - room.createdAt)],
    [
      "test",
      [getTestText(config), config.language, ...getModifierTexts(config)].join(
        " · ",
      ),
    ],
    [
      "match",
      room.matchRaces === undefined
        ? getMatchText(room.tribeMode)
        : `${getMatchText(room.tribeMode)}, ${room.matchRaces} races done`,
    ],
    ["seed", room.seed === undefined ? "none yet" : String(room.seed)],
    ["server", room.version],
  ];
  if (room.queue !== undefined) facts.push(["queue", room.queue]);
  return facts;
}

export function formatEventTime(at: number): string {
  return new Date(at).toLocaleTimeString("en-GB");
}

/** Everything shown about the room, to paste into a bug report. */
export function getDebugText(room: AdminRoomDebug): string {
  const type =
    room.type === "mm" ? "matchmaking" : room.isPrivate ? "private" : "public";
  return [
    `room ${room.id} "${room.name}" (${type})`,
    // unlike the times on the page, which are the admin's
    `at ${new Date(room.now).toISOString()}`,
    "",
    ...getRoomFacts(room).map(([label, value]) => `${label}: ${value}`),
    `config: ${JSON.stringify(room.config)}`,
    "",
    `players (${room.players.length})`,
    ...room.players.map((it) =>
      [
        `- ${it.name}${it.isGuest ? " (guest)" : ""}${it.isLeader ? " (leader)" : ""} ${it.id}`,
        it.status,
        `progress ${getProgressText(it)}`,
        `last update ${getLastUpdateText(it, room.now)}`,
        `ping ${getPingText(it)}`,
        it.transport,
        getBrowserText(it.userAgent),
        `connected for ${formatShortDuration(room.now - it.connectedAt)}`,
        ...(it.score === undefined ? [] : [`score ${it.score}`]),
      ].join(" | "),
    ),
    ...(room.race === undefined
      ? []
      : [
          "",
          `race ticks (${getRaceText(room)})`,
          ...room.players
            .filter((it) => it.tick !== undefined)
            .map((it) => `- ${it.name}: ${getTickText(it)}`),
        ]),
    ...(getResultPlayers(room).length === 0
      ? []
      : [
          "",
          "results",
          ...getResultPlayers(room).map(
            (it) => `- ${it.name}: ${getResultText(it)}`,
          ),
        ]),
    "",
    "events",
    ...room.events.map(
      (it) => `${new Date(it.at).toISOString().slice(11, 23)} ${it.text}`,
    ),
  ].join("\n");
}
