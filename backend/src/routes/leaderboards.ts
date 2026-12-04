import {
  and,
  asc,
  count,
  desc,
  eq,
  gt,
  gte,
  lt,
  or,
  sql,
  type SQL,
} from "drizzle-orm";
import type { BatchItem } from "drizzle-orm/batch";
import type { leaderboardsContract } from "@monkeytype/contracts/leaderboards";
import type { LeaderboardEntry } from "@monkeytype/schemas/leaderboards";
import type { Handlers } from "../contract";
import { CONFIGURATION } from "../configuration";
import * as t from "../db/schema";
import { isDev, type AppContext, type AppEnv } from "../env";
import { MonkeyError } from "../error";

type DB = AppEnv["Variables"]["db"];
type BoardStats = { count: number; buckets: Record<string, number> };

const lb = t.leaderboardEntries;
const stats = t.leaderboardStats;

// 0.5-WPM buckets (power of 2 so wpm * 2 and (bucket + 1) / 2 are exact IEEE-754 floats)
const BUCKETS_PER_WPM = 2;

export const LEADERBOARD_BOARDS = [
  { mode: "time", mode2: "15", language: "english" },
  { mode: "time", mode2: "60", language: "english" },
] as const;

export function minTimeTyping(c: AppContext): number {
  return isDev(c) ? 0 : CONFIGURATION.leaderboards.minTimeTyping;
}

export function wpmBucket(wpm: number): number {
  return Math.floor(Math.max(0, wpm) * BUCKETS_PER_WPM);
}

function bucketKey(bucket: number): string {
  return `b${bucket}`;
}

function bucketPath(bucket: number): string {
  return `$.${bucketKey(bucket)}`;
}

function boardWhere(mode: string, mode2: string, language: string): SQL {
  return and(
    eq(stats.mode, mode),
    eq(stats.mode2, mode2),
    eq(stats.language, language),
  ) as SQL;
}

/**
 * Leaderboards are read from `leaderboard_entries` (one row per user and
 * leaderboard, written only when a result beats the user's entry). Board totals
 * and 0.5-WPM bucket counts live in `leaderboard_stats` (1 row per board) so
 * counts are O(1) and rank lookups only scan the user's own 0.5-WPM slice.
 */
function visibleWhere(
  minTime: number,
  mode: string,
  mode2: string,
  language: string,
): SQL {
  return and(
    eq(lb.mode, mode),
    eq(lb.mode2, mode2),
    eq(lb.language, language),
    eq(t.users.banned, false),
    eq(t.users.lbOptOut, false),
    gte(t.users.timeTyping, minTime),
  ) as SQL;
}

function visible(
  c: AppContext,
  mode: string,
  mode2: string,
  language: string,
): SQL {
  return visibleWhere(minTimeTyping(c), mode, mode2, language);
}

const entryColumns = {
  uid: lb.uid,
  name: t.users.name,
  wpm: lb.wpm,
  acc: lb.acc,
  raw: lb.raw,
  consistency: lb.consistency,
  timestamp: lb.timestamp,
};

/** Atomic O(1) increment of `leaderboard_stats` when an eligible entry is added. */
export function addStatsEntryStatement(
  db: DB,
  mode: string,
  mode2: string,
  language: string,
  wpm: number,
  now = Date.now(),
): BatchItem<"sqlite"> {
  const path = bucketPath(wpmBucket(wpm));
  return db
    .update(stats)
    .set({
      count: sql`${stats.count} + 1`,
      buckets: sql<
        Record<string, number>
      >`json_set(${stats.buckets}, ${path}, COALESCE(json_extract(${stats.buckets}, ${path}), 0) + 1)`,
      updatedAt: now,
    })
    .where(boardWhere(mode, mode2, language));
}

/**
 * Atomic O(1) bucket move when an eligible entry improves WPM. Returns `null`
 * when the new WPM stays in the same 0.5-WPM bucket (no write needed).
 */
export function moveStatsEntryStatement(
  db: DB,
  mode: string,
  mode2: string,
  language: string,
  oldWpm: number,
  newWpm: number,
  now = Date.now(),
): BatchItem<"sqlite"> | null {
  const oldBucket = wpmBucket(oldWpm);
  const newBucket = wpmBucket(newWpm);
  if (oldBucket === newBucket) return null;
  const oldPath = bucketPath(oldBucket);
  const newPath = bucketPath(newBucket);
  return db
    .update(stats)
    .set({
      buckets: sql<Record<string, number>>`json_set(
        CASE
          WHEN COALESCE(json_extract(${stats.buckets}, ${oldPath}), 0) <= 1
          THEN json_remove(${stats.buckets}, ${oldPath})
          ELSE json_set(${stats.buckets}, ${oldPath}, json_extract(${stats.buckets}, ${oldPath}) - 1)
        END,
        ${newPath},
        COALESCE(json_extract(${stats.buckets}, ${newPath}), 0) + 1
      )`,
      updatedAt: now,
    })
    .where(boardWhere(mode, mode2, language));
}

/** Atomic O(1) decrement of `leaderboard_stats` when an eligible entry is removed. */
export function removeStatsEntryStatement(
  db: DB,
  mode: string,
  mode2: string,
  language: string,
  wpm: number,
  now = Date.now(),
): BatchItem<"sqlite"> {
  const path = bucketPath(wpmBucket(wpm));
  return db
    .update(stats)
    .set({
      count: sql`MAX(0, ${stats.count} - 1)`,
      buckets: sql<Record<string, number>>`CASE
        WHEN COALESCE(json_extract(${stats.buckets}, ${path}), 0) <= 1
        THEN json_remove(${stats.buckets}, ${path})
        ELSE json_set(${stats.buckets}, ${path}, json_extract(${stats.buckets}, ${path}) - 1)
      END`,
      updatedAt: now,
    })
    .where(boardWhere(mode, mode2, language));
}

/** Batch statements to decrement `leaderboard_stats` for a user's eligible entries. */
export async function removeUserFromLeaderboardStats(
  c: AppContext,
  user: {
    uid: string;
    banned: boolean;
    lbOptOut: boolean;
    timeTyping: number;
  },
  now = Date.now(),
): Promise<BatchItem<"sqlite">[]> {
  if (user.banned || user.lbOptOut || user.timeTyping < minTimeTyping(c)) {
    return [];
  }
  const entries = await c.var.db
    .select({
      mode: lb.mode,
      mode2: lb.mode2,
      language: lb.language,
      wpm: lb.wpm,
    })
    .from(lb)
    .where(eq(lb.uid, user.uid));
  return entries.map((entry) =>
    removeStatsEntryStatement(
      c.var.db,
      entry.mode,
      entry.mode2,
      entry.language,
      entry.wpm,
      now,
    ),
  );
}

/** Recomputes and stores a board's 1-row `leaderboard_stats` snapshot. */
export async function rebuildLeaderboardStats(
  db: DB,
  minTime: number,
  mode: string,
  mode2: string,
  language: string,
  now = Date.now(),
): Promise<BoardStats> {
  const bucketCol = sql<number>`cast(${lb.wpm} * ${BUCKETS_PER_WPM} as integer)`;
  const rows = await db
    .select({ bucket: bucketCol, count: count() })
    .from(lb)
    .innerJoin(t.users, eq(t.users.uid, lb.uid))
    .where(visibleWhere(minTime, mode, mode2, language))
    .groupBy(bucketCol);

  const buckets: Record<string, number> = {};
  let total = 0;
  for (const row of rows) {
    buckets[bucketKey(row.bucket)] = row.count;
    total += row.count;
  }

  await db
    .insert(stats)
    .values({ mode, mode2, language, count: total, buckets, updatedAt: now })
    .onConflictDoUpdate({
      target: [stats.mode, stats.mode2, stats.language],
      set: { count: total, buckets, updatedAt: now },
    });

  return { count: total, buckets };
}

/** Reconciles all leaderboard stats rows (used by the scheduled cron trigger). */
export async function rebuildAllLeaderboardStats(
  db: DB,
  minTime: number,
  now = Date.now(),
): Promise<void> {
  for (const board of LEADERBOARD_BOARDS) {
    await rebuildLeaderboardStats(
      db,
      minTime,
      board.mode,
      board.mode2,
      board.language,
      now,
    );
  }
}

async function getBoardStats(
  c: AppContext,
  mode: string,
  mode2: string,
  language: string,
): Promise<BoardStats> {
  const row = await c.var.db
    .select({ count: stats.count, buckets: stats.buckets })
    .from(stats)
    .where(boardWhere(mode, mode2, language))
    .get();
  if (row !== undefined) return row;
  return rebuildLeaderboardStats(
    c.var.db,
    minTimeTyping(c),
    mode,
    mode2,
    language,
  );
}

async function getCount(
  c: AppContext,
  mode: string,
  mode2: string,
  language: string,
): Promise<number> {
  return (await getBoardStats(c, mode, mode2, language)).count;
}

export async function getRank(
  c: AppContext,
  mode: string,
  mode2: string,
  language: string,
  uid: string,
): Promise<(LeaderboardEntry & { count: number }) | null> {
  const where = visible(c, mode, mode2, language);
  const entry = await c.var.db
    .select(entryColumns)
    .from(lb)
    .innerJoin(t.users, eq(t.users.uid, lb.uid))
    .where(and(where, eq(lb.uid, uid)))
    .get();
  if (entry === undefined) return null;

  const boardStats = await getBoardStats(c, mode, mode2, language);
  const bucket = wpmBucket(entry.wpm);
  let aheadBuckets = 0;
  for (const [key, n] of Object.entries(boardStats.buckets)) {
    if (Number(key.slice(1)) > bucket) aheadBuckets += n;
  }

  // scan only eligible entries in [entry.wpm, (bucket + 1) / 2) using leaderboard_rank index
  const bucketUpper = (bucket + 1) / BUCKETS_PER_WPM;
  const aheadInBucket = await c.var.db
    .select({ count: count() })
    .from(lb)
    .innerJoin(t.users, eq(t.users.uid, lb.uid))
    .where(
      and(
        where,
        gte(lb.wpm, entry.wpm),
        lt(lb.wpm, bucketUpper),
        or(
          gt(lb.wpm, entry.wpm),
          and(eq(lb.wpm, entry.wpm), gt(lb.acc, entry.acc)),
          and(
            eq(lb.wpm, entry.wpm),
            eq(lb.acc, entry.acc),
            lt(lb.timestamp, entry.timestamp),
          ),
        ),
      ),
    )
    .get();

  return {
    ...entry,
    rank: aheadBuckets + (aheadInBucket?.count ?? 0) + 1,
    count: boardStats.count,
  };
}

function checkMode(mode: string, mode2: string, language: string): void {
  if (
    mode !== "time" ||
    (mode2 !== "15" && mode2 !== "60") ||
    language !== "english"
  ) {
    throw new MonkeyError(404, "There is no leaderboard for this mode");
  }
}

export const leaderboards: Handlers<typeof leaderboardsContract> = {
  async get({ query }, c) {
    const { mode, mode2, language, page, pageSize } = query;
    checkMode(mode, mode2, language);
    const [rows, totalCount] = await Promise.all([
      c.var.db
        .select(entryColumns)
        .from(lb)
        .innerJoin(t.users, eq(t.users.uid, lb.uid))
        .where(visible(c, mode, mode2, language))
        .orderBy(desc(lb.wpm), desc(lb.acc), asc(lb.timestamp))
        .limit(pageSize)
        .offset(page * pageSize),
      getCount(c, mode, mode2, language),
    ]);
    return {
      message: "Leaderboard retrieved",
      data: {
        count: totalCount,
        pageSize,
        entries: rows.map((it, i) => ({
          ...it,
          rank: page * pageSize + i + 1,
        })),
      },
    };
  },

  async getRank({ query }, c) {
    const rank = await getRank(
      c,
      query.mode,
      query.mode2,
      query.language,
      c.var.token.uid,
    );
    if (rank === null) return { message: "Rank retrieved", data: null };
    return { message: "Rank retrieved", data: rank };
  },
};
