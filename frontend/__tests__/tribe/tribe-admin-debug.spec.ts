import { describe, expect, it } from "vitest";

import {
  getBrowserText,
  getDebugText,
  getResultNote,
  getResultPlayers,
  getRoomFacts,
} from "../../src/ts/tribe/tribe-admin-debug";
import { debugRoom } from "../__testData__/tribe-admin";

describe("tribe admin debug", () => {
  it.each([
    [
      "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36",
      "Chrome 143, macOS",
    ],
    [
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36 Edg/143.0.0.0",
      "Edge 143, Windows",
    ],
    [
      "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1",
      "Safari 18, iOS",
    ],
    ["curl", "unknown"],
    [undefined, "unknown"],
  ])("names the browser in %s", (userAgent, expected) => {
    expect(getBrowserText(userAgent)).toBe(expected);
  });

  it("shows the state, running timers and test", () => {
    const facts = Object.fromEntries(getRoomFacts(debugRoom));
    expect(facts).toMatchObject({
      state: "RACE_ONGOING for 1m",
      timers: "race ends in 12s",
      match: "single race",
      seed: "1234",
      server: "26.12.31",
    });
    expect(facts["test"]).toContain("words 50 · english");
    const stuck = { ...debugRoom, isChangingState: true };
    expect(Object.fromEntries(getRoomFacts(stuck))["state"]).toBe(
      "RACE_ONGOING for 1m, changing",
    );
  });

  it("lists results, and who the room waits for", () => {
    const [ann] = debugRoom.players;
    if (ann === undefined) throw new Error("no player");
    const bob = {
      ...ann,
      name: "bob",
      status: "finished",
      result: {
        wpm: 80,
        raw: 84,
        acc: 97,
        consistency: 75,
        testDuration: 30,
        charStats: [200, 3, 1, 0],
        place: 1,
        resolve: {
          login: true as const,
          bailedOut: true,
          valid: false as const,
          invalidReason: "test too short",
        },
      },
    };
    const racing = { ...debugRoom, players: [ann, bob] };
    const names = (room: typeof racing): string[] =>
      getResultPlayers(room).map((it) => it.name);
    expect(names(racing)).toEqual(["bob"]);
    expect(names({ ...racing, state: "RACE_AWAITING_RESULTS" })).toEqual([
      "ann",
      "bob",
    ]);
    expect(getResultNote(ann)).toBe("not in yet");
    expect(getDebugText(racing)).toContain(
      "- bob: place 1, 80 wpm, raw 84, acc 97, consistency 75, 30s, chars 200/3/1/0, invalid: test too short, bailed out",
    );
  });

  it("copies all of it as text", () => {
    const text = getDebugText(debugRoom);
    expect(text).toContain('room abc123 "Friday races" (private)');
    expect(text).toContain("at 2026-01-02T03:04:05.000Z");
    expect(text).toContain(
      "- ann (leader) socket1 | racing | progress 42% · 81 wpm · 97% | last update 1.5s ago | ping 40 ms (worst 95) | websocket | Firefox 140, Windows | connected for 11m",
    );
    expect(text).toContain(
      "race ticks (60.0s in · ticks every 100 ms · stats every 1000 ms · wpm 81.4-85 · raw 82-90)",
    );
    expect(text).toContain(
      "- ann: key 0, 312 ticks, 7 with a mistake, caret word 21 letter 3 at 58500 ms, raw 82, wpm 81.4, afk false",
    );
    expect(text).toContain("02:54:15.000 ann joined");
    // private: not for a bug report
    expect(text).not.toContain("a <b> c");
  });
});
