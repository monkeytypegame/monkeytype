import { beforeEach, describe, expect, it, vi } from "vitest";
import { env } from "cloudflare:workers";
import worker, { app } from "../src/index";
import { call, completedEvent, emulatorToken, signUp } from "./helpers";

async function entry(
  uid: string,
  wpm: number,
  acc = 95,
  timestamp = 1,
  mode2: "15" | "60" = "60",
): Promise<void> {
  await signUp(uid);
  await env.DB.prepare("UPDATE users SET time_typing = ? WHERE uid = ?")
    .bind(3 * 60 * 60, uid)
    .run();
  await env.DB.prepare(
    "INSERT INTO leaderboard_entries (mode, mode2, language, uid, wpm, acc, raw, consistency, timestamp) VALUES ('time', ?, 'english', ?, ?, ?, ?, 80, ?)",
  )
    .bind(mode2, uid, wpm, acc, wpm, timestamp)
    .run();
}

async function eligibleSignUp(uid: string): Promise<void> {
  await signUp(uid);
  await env.DB.prepare(
    "UPDATE users SET added_at = ?, time_typing = ? WHERE uid = ?",
  )
    .bind(Date.now() - 24 * 60 * 60 * 1000, 3 * 60 * 60, uid)
    .run();
}

/** Wraps D1 to record every executed SQL query and sum `meta.rows_read`. */
function traceDb(db: D1Database): {
  db: D1Database;
  queries: string[];
  rowsRead: () => number;
} {
  const queries: string[] = [];
  let totalRowsRead = 0;

  const recordMeta = <T>(res: T): T => {
    const meta = (res as { meta?: { rows_read?: number } } | null)?.meta;
    if (typeof meta?.rows_read === "number") {
      totalRowsRead += meta.rows_read;
    }
    return res;
  };

  const wrapStatement = (
    stmt: D1PreparedStatement,
    sqlText: string,
  ): D1PreparedStatement =>
    new Proxy(stmt, {
      get(target, prop, receiver) {
        const value = Reflect.get(target, prop, receiver);
        if (typeof value !== "function") return value;
        if (prop === "bind") {
          return (...args: unknown[]) =>
            wrapStatement(
              (value as (...a: unknown[]) => D1PreparedStatement).apply(
                target,
                args,
              ),
              sqlText,
            );
        }
        if (prop === "all" || prop === "run") {
          return async (...args: unknown[]) =>
            recordMeta(
              await (value as (...a: unknown[]) => Promise<unknown>).apply(
                target,
                args,
              ),
            );
        }
        if (prop === "raw") {
          return async (...args: unknown[]) => {
            if (/^\s*select\b/i.test(sqlText)) {
              // raw() strips D1's meta object; run all() once in the test spy to read rows_read
              recordMeta(await target.all());
            }
            return (value as (...a: unknown[]) => Promise<unknown>).apply(
              target,
              args,
            );
          };
        }
        return (value as (...a: unknown[]) => unknown).bind(target);
      },
    });

  const proxied = new Proxy(db, {
    get(target, prop, receiver) {
      const value = Reflect.get(target, prop, receiver);
      if (typeof value !== "function") return value;
      if (prop === "prepare") {
        return (sqlText: string) => {
          queries.push(sqlText);
          return wrapStatement(target.prepare(sqlText), sqlText);
        };
      }
      if (prop === "batch") {
        return async (stmts: D1PreparedStatement[]) => {
          const results = await target.batch(stmts);
          for (const r of results) recordMeta(r);
          return results;
        };
      }
      return (value as (...a: unknown[]) => unknown).bind(target);
    },
  });

  return { db: proxied, queries, rowsRead: () => totalRowsRead };
}

async function tracedCall(
  db: D1Database,
  method: string,
  path: string,
  uid?: string,
): Promise<{ status: number; body: { message: string; data: any } }> {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };
  if (uid !== undefined) {
    headers["Authorization"] = `Bearer ${emulatorToken(uid)}`;
  }
  const res = await app.request(path, { method, headers }, { ...env, DB: db });
  return { status: res.status, body: (await res.json()) as any };
}

const query60 = "language=english&mode=time&mode2=%2260%22";
const query15 = "language=english&mode=time&mode2=%2215%22";

describe("leaderboards", () => {
  beforeEach(async () => {
    await env.DB.batch([
      env.DB.prepare("DELETE FROM leaderboard_stats"),
      env.DB.prepare("DELETE FROM users"),
    ]);
  });

  it("ranks by wpm, then acc, then time and paginates", async () => {
    await entry("a", 100);
    await entry("b", 120);
    await entry("c", 100, 99);
    await entry("d", 100, 95, 0);

    const page0 = await call(
      "GET",
      `/leaderboards?${query60}&page=0&pageSize=10`,
    );
    expect(page0.status).toBe(200);
    expect(page0.body.data.count).toBe(4);
    expect(
      page0.body.data.entries.map(
        (it: { uid: string; rank: number }) => `${it.rank}${it.uid}`,
      ),
    ).toEqual(["1b", "2c", "3d", "4a"]);

    const page1 = await call(
      "GET",
      `/leaderboards?${query60}&page=1&pageSize=10`,
    );
    expect(page1.body.data.entries).toEqual([]);

    const rank = await call("GET", `/leaderboards/rank?${query60}`, {
      uid: "a",
    });
    expect(rank.body.data).toMatchObject({
      uid: "a",
      rank: 4,
      count: 4,
      name: "a",
    });
  });

  it("handles ties and 0.5-WPM bucket boundaries accurately", async () => {
    await entry("b1", 99.99, 98, 1);
    await entry("b2", 100.0, 95, 2);
    await entry("b3", 100.0, 95, 2); // exact tie with b2
    await entry("b4", 100.25, 95, 1);
    await entry("b5", 100.49, 95, 1);
    await entry("b6", 100.5, 95, 1); // next bucket boundary
    await entry("b7", 100.51, 95, 1);

    const expected: Record<string, number> = {
      b7: 1,
      b6: 2,
      b5: 3,
      b4: 4,
      b2: 5,
      b3: 5,
      b1: 7,
    };
    for (const [uid, expectedRank] of Object.entries(expected)) {
      const rank = await call("GET", `/leaderboards/rank?${query60}`, { uid });
      expect(rank.body.data).toMatchObject({
        uid,
        rank: expectedRank,
        count: 7,
      });
    }
  });

  it("handles empty boards and unranked users", async () => {
    await signUp("unranked");

    const board = await call(
      "GET",
      `/leaderboards?${query15}&page=0&pageSize=10`,
    );
    expect(board.status).toBe(200);
    expect(board.body.data).toMatchObject({ count: 0, entries: [] });

    const rank = await call("GET", `/leaderboards/rank?${query15}`, {
      uid: "unranked",
    });
    expect(rank.status).toBe(200);
    expect(rank.body.data).toBeNull();
  });

  it("hides banned, opted out and new users", async () => {
    await entry("banned", 200);
    await env.DB.prepare(
      "UPDATE users SET banned = 1 WHERE uid = 'banned'",
    ).run();
    await entry("optout", 200);
    expect(
      (await call("POST", "/users/optOutOfLeaderboards", { uid: "optout" }))
        .status,
    ).toBe(200);
    await entry("newbie", 200);
    await env.DB.prepare(
      "UPDATE users SET time_typing = 0 WHERE uid = 'newbie'",
    ).run();

    const res = await call("GET", `/leaderboards?${query60}&page=0`);
    const uids = res.body.data.entries.map((it: { uid: string }) => it.uid);
    expect(uids).not.toContain("banned");
    expect(uids).not.toContain("optout");
    expect(uids).not.toContain("newbie");
    expect(res.body.data.count).toBe(0);
    const rank = await call("GET", `/leaderboards/rank?${query60}`, {
      uid: "newbie",
    });
    expect(rank.body.data).toBeNull();
  });

  it("keeps cached stats accurate across score improvements, threshold crossing, and deletions/resets", async () => {
    await eligibleSignUp("u1");
    await eligibleSignUp("u2");
    await eligibleSignUp("u3");

    // warm leaderboard_stats on empty board first so all mutations test incremental updates
    const empty = await call("GET", `/leaderboards?${query15}&page=0`);
    expect(empty.body.data.count).toBe(0);

    // 3 eligible users submit initial PBs
    await call("POST", "/results", {
      uid: "u1",
      body: { result: completedEvent({ mode2: "15", wpm: 100.1 }) },
    });
    await call("POST", "/results", {
      uid: "u2",
      body: { result: completedEvent({ mode2: "15", wpm: 110.0 }) },
    });
    await call("POST", "/results", {
      uid: "u3",
      body: { result: completedEvent({ mode2: "15", wpm: 120.0 }) },
    });

    expect(
      (await call("GET", `/leaderboards/rank?${query15}`, { uid: "u1" })).body
        .data,
    ).toMatchObject({ rank: 3, count: 3 });

    // u1 improves within the same 0.5-WPM bucket (100.1 -> 100.4)
    await env.DB.prepare("DELETE FROM results WHERE uid = 'u1'").run();
    await call("POST", "/results", {
      uid: "u1",
      body: { result: completedEvent({ mode2: "15", wpm: 100.4 }) },
    });
    expect(
      (await call("GET", `/leaderboards/rank?${query15}`, { uid: "u1" })).body
        .data,
    ).toMatchObject({ rank: 3, count: 3 });

    // u1 improves across buckets to #1 (100.4 -> 130.0)
    await env.DB.prepare("DELETE FROM results WHERE uid = 'u1'").run();
    await call("POST", "/results", {
      uid: "u1",
      body: { result: completedEvent({ mode2: "15", wpm: 130.0 }) },
    });
    expect(
      (await call("GET", `/leaderboards/rank?${query15}`, { uid: "u1" })).body
        .data,
    ).toMatchObject({ rank: 1, count: 3 });
    expect(
      (await call("GET", `/leaderboards/rank?${query15}`, { uid: "u3" })).body
        .data,
    ).toMatchObject({ rank: 2, count: 3 });

    // newbie records a PB below minTimeTyping, then crosses threshold on a words test
    await signUp("rising");
    await env.DB.prepare(
      "UPDATE users SET added_at = ?, time_typing = ? WHERE uid = 'rising'",
    )
      .bind(Date.now() - 24 * 60 * 60 * 1000, 2 * 60 * 60 - 20)
      .run();
    await call("POST", "/results", {
      uid: "rising",
      body: { result: completedEvent({ mode2: "15", wpm: 125.0 }) },
    });
    // still 5s short of 2h: unranked, count unchanged
    expect(
      (await call("GET", `/leaderboards/rank?${query15}`, { uid: "rising" }))
        .body.data,
    ).toBeNull();
    expect(
      (await call("GET", `/leaderboards?${query15}&page=0`)).body.data.count,
    ).toBe(3);

    // non-leaderboard words test pushes rising over 2h
    await env.DB.prepare("DELETE FROM results WHERE uid = 'rising'").run();
    await call("POST", "/results", {
      uid: "rising",
      body: {
        result: completedEvent({
          mode: "words",
          mode2: "25",
          testDuration: 20,
          wpm: 90,
        }),
      },
    });
    expect(
      (await call("GET", `/leaderboards/rank?${query15}`, { uid: "rising" }))
        .body.data,
    ).toMatchObject({ rank: 2, count: 4 });
    expect(
      (await call("GET", `/leaderboards/rank?${query15}`, { uid: "u3" })).body
        .data,
    ).toMatchObject({ rank: 3, count: 4 });

    // account reset removes u1 (#1) and shifts remaining users up
    expect((await call("PATCH", "/users/reset", { uid: "u1" })).status).toBe(
      200,
    );
    expect(
      (await call("GET", `/leaderboards/rank?${query15}`, { uid: "u1" })).body
        .data,
    ).toBeNull();
    expect(
      (await call("GET", `/leaderboards/rank?${query15}`, { uid: "rising" }))
        .body.data,
    ).toMatchObject({ rank: 1, count: 3 });

    // deletePersonalBests removes rising (#1)
    expect(
      (await call("DELETE", "/users/personalBests", { uid: "rising" })).status,
    ).toBe(200);
    expect(
      (await call("GET", `/leaderboards/rank?${query15}`, { uid: "u3" })).body
        .data,
    ).toMatchObject({ rank: 1, count: 2 });

    // optOutOfLeaderboards removes u3 (#1)
    expect(
      (await call("POST", "/users/optOutOfLeaderboards", { uid: "u3" })).status,
    ).toBe(200);
    expect(
      (await call("GET", `/leaderboards/rank?${query15}`, { uid: "u2" })).body
        .data,
    ).toMatchObject({ rank: 1, count: 1 });

    // DELETE /users removes the last user (u2) and leaves the board empty
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(new Response("{}", { status: 200 }));
    try {
      expect((await call("DELETE", "/users", { uid: "u2" })).status).toBe(200);
    } finally {
      fetchSpy.mockRestore();
    }
    const afterAllRemoved = await call(
      "GET",
      `/leaderboards?${query15}&page=0`,
    );
    expect(afterAllRemoved.body.data).toMatchObject({ count: 0, entries: [] });
    const statsRow = await env.DB.prepare(
      "SELECT count, buckets FROM leaderboard_stats WHERE mode = 'time' AND mode2 = '15' AND language = 'english'",
    ).first<{ count: number; buckets: string }>();
    expect(statsRow).toEqual({ count: 0, buckets: "{}" });
  });

  it("reconciles out-of-band SQL bans via the scheduled cron handler", async () => {
    await entry("ok1", 100, 95, 1, "15");
    await entry("cheater", 200, 99, 1, "15");
    expect(
      (await call("GET", `/leaderboards/rank?${query15}`, { uid: "ok1" })).body
        .data,
    ).toMatchObject({ rank: 2, count: 2 });

    // simulate manual admin ban directly in SQL
    await env.DB.prepare(
      "UPDATE users SET banned = 1 WHERE uid = 'cheater'",
    ).run();

    const waitUntilPromises: Promise<unknown>[] = [];
    await worker.scheduled({} as ScheduledController, env, {
      waitUntil(p: Promise<unknown>) {
        waitUntilPromises.push(p);
      },
      passThroughOnException: vi.fn(),
    } as unknown as ExecutionContext);
    await Promise.all(waitUntilPromises);

    expect(
      (await call("GET", `/leaderboards/rank?${query15}`, { uid: "ok1" })).body
        .data,
    ).toMatchObject({ rank: 1, count: 1 });
  });

  it("does not scan leaderboard_entries on profile load and bounds rank reads to one bucket", async () => {
    // populate 60 users across distinct 0.5-WPM buckets on both time 15 and time 60
    for (let i = 0; i < 60; i++) {
      const uid = `p${i}`;
      const wpm = 50 + i * 2; // distinct buckets: 50, 52, ..., 168
      await signUp(uid);
      await env.DB.prepare("UPDATE users SET time_typing = ? WHERE uid = ?")
        .bind(3 * 60 * 60, uid)
        .run();
      await env.DB.prepare(
        "INSERT INTO leaderboard_entries (mode, mode2, language, uid, wpm, acc, raw, consistency, timestamp) VALUES ('time', '15', 'english', ?, ?, 98, ?, 80, 1), ('time', '60', 'english', ?, ?, 98, ?, 80, 1)",
      )
        .bind(uid, wpm, wpm, uid, wpm, wpm)
        .run();
    }

    // warm leaderboard_stats for both boards
    expect(
      (await call("GET", `/leaderboards?${query15}&page=0&pageSize=10`)).body
        .data.count,
    ).toBe(60);
    expect(
      (await call("GET", `/leaderboards?${query60}&page=0&pageSize=10`)).body
        .data.count,
    ).toBe(60);

    // 1. Profile load (GET /users) must never touch leaderboard_entries or leaderboard_stats
    const profileTrace = traceDb(env.DB);
    const profileRes = await tracedCall(profileTrace.db, "GET", "/users", "p0");
    expect(profileRes.status).toBe(200);
    expect(
      profileTrace.queries.some((q) => /leaderboard_(entries|stats)/i.test(q)),
    ).toBe(false);
    expect(profileTrace.queries).toHaveLength(1);
    expect(profileTrace.rowsRead()).toBe(1);

    // 2. GET /leaderboards/rank for the slowest user (#60) must NOT scan the 59 entries ahead
    const rankTrace = traceDb(env.DB);
    const rankRes = await tracedCall(
      rankTrace.db,
      "GET",
      `/leaderboards/rank?${query60}`,
      "p0",
    );
    expect(rankRes.status).toBe(200);
    expect(rankRes.body.data).toMatchObject({ uid: "p0", rank: 60, count: 60 });
    // only reads: user's own entry + user row (2), 1 leaderboard_stats row (1),
    // and the 1 entry in p0's own 0.5-WPM bucket + user row (2) — far below 60!
    expect(rankTrace.rowsRead()).toBeGreaterThan(0);
    expect(rankTrace.rowsRead()).toBeLessThan(15);

    // 3. GET /leaderboards page 0 must read the page + 1 stats row (not scan all 60 for count)
    const boardTrace = traceDb(env.DB);
    const boardRes = await tracedCall(
      boardTrace.db,
      "GET",
      `/leaderboards?${query60}&page=0&pageSize=10`,
    );
    expect(boardRes.status).toBe(200);
    expect(boardRes.body.data.count).toBe(60);
    expect(boardRes.body.data.entries).toHaveLength(10);
    // 10 entries + 10 joined user rows + 1 leaderboard_stats row (well under 60 * 2)
    expect(boardTrace.rowsRead()).toBeGreaterThan(10);
    expect(boardTrace.rowsRead()).toBeLessThan(30);
  });

  it("only serves english time 15/60", async () => {
    const res = await call(
      "GET",
      "/leaderboards?language=english&mode=words&mode2=%2210%22&page=0",
    );
    expect(res.status).toBe(404);
  });
});
