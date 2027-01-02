import { beforeEach, describe, expect, it, vi } from "vitest";

type MockState = {
  uid: string | null;
  userData:
    | { uid: string; weakspot?: Record<string, [string, number, number][]> }
    | undefined;
  msSinceLastInput: number | null;
  language: string;
};

const { state, saveWeakspotScores } = vi.hoisted(() => ({
  state: {
    uid: null,
    userData: undefined,
    msSinceLastInput: 200,
    language: "english",
  } as MockState,
  saveWeakspotScores: vi.fn(async () => undefined),
}));

vi.mock("../../src/ts/auth/state", () => ({
  getUserId: () => state.uid,
}));
vi.mock("../../src/ts/config/store", () => ({
  getConfig: {
    get language() {
      return state.language;
    },
  },
}));
vi.mock("../../src/ts/queries/user", () => ({
  getUserData: () => state.userData,
  saveWeakspotScores,
}));
vi.mock("../../src/ts/test/engine/events/live-cache", () => ({
  getLiveCachedMsSinceLastInputEvent: () => state.msSinceLastInput,
}));

import * as WeakSpot from "../../src/ts/test/weak-spot";

const { serializeScores, reset } = WeakSpot.__testing;

function type(char: string, times: number, ms: number, correct = true): void {
  state.msSinceLastInput = ms;
  for (let i = 0; i < times; i++) WeakSpot.updateScore(char, correct);
}

describe("weak-spot", () => {
  beforeEach(() => {
    reset();
    saveWeakspotScores.mockClear();
    state.uid = null;
    state.userData = undefined;
    state.language = "english";
  });

  it("keeps scores for the session while signed out, and never saves them", async () => {
    type("a", 3, 100);
    expect(serializeScores("english")).toEqual([["a", 100, 3]]);

    await WeakSpot.saveScores();
    expect(saveWeakspotScores).not.toHaveBeenCalled();
  });

  it("adds the penalty for a mistyped letter", () => {
    type("b", 1, 100, false);
    expect(serializeScores("english")).toEqual([["b", 5100, 1]]);
  });

  it("loads the signed in user's saved scores and saves them back", async () => {
    state.uid = "userA";
    state.userData = { uid: "userA", weakspot: { english: [["q", 900, 10]] } };

    type("q", 1, 900);
    await WeakSpot.saveScores();

    expect(saveWeakspotScores).toHaveBeenCalledWith("english", [
      ["q", 900, 11],
    ]);
  });

  it("does not save before the saved scores were loaded", async () => {
    state.uid = "userA";
    type("a", 2, 100);

    await WeakSpot.saveScores();
    expect(saveWeakspotScores).not.toHaveBeenCalled();
  });

  it("drops the scores when the user changes", () => {
    state.uid = "userA";
    state.userData = { uid: "userA", weakspot: { english: [["q", 900, 10]] } };
    type("a", 3, 100);

    state.uid = "userB";
    state.userData = { uid: "userB" };

    expect(serializeScores("english")).toEqual([]);
  });

  it("ignores saved scores of another user", () => {
    state.uid = "userB";
    state.userData = { uid: "userA", weakspot: { english: [["q", 900, 10]] } };

    expect(serializeScores("english")).toEqual([]);
  });

  it("keeps languages apart", () => {
    type("a", 3, 100);
    state.language = "german";
    type("ü", 3, 300);

    expect(serializeScores("english")).toEqual([["a", 100, 3]]);
    expect(serializeScores("german")).toEqual([["ü", 300, 3]]);
  });

  it("ranks letters slowest first, without whitespace or rare letters", () => {
    expect(
      WeakSpot.rankWeakLetters(
        [
          ["a", 100, 10],
          [" ", 9000, 10],
          ["z", 8000, 2],
          ["q", 700, 5],
        ],
        5,
      ).map((it) => it.char),
    ).toEqual(["q", "a"]);
  });

  it("shows how a letter changed since the test started", () => {
    type("a", 5, 400);
    WeakSpot.snapshotScores();
    type("a", 5, 100);

    const [letter] = WeakSpot.getWeakestLetters(5);
    expect(letter?.char).toBe("a");
    expect(letter?.change).toBeGreaterThan(0);
  });

  it("prefers words with weak letters", () => {
    type("q", 5, 2000);
    type("e", 5, 100);
    const words = ["eee", "qqq"];
    let i = 0;
    const wordset = {
      randomWord: () => words[i++ % 2] as string,
    } as unknown as Parameters<typeof WeakSpot.getWord>[0];

    expect(WeakSpot.getWord(wordset)).toBe("qqq");
  });
});
