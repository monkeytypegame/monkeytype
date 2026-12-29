import { render } from "@solidjs/testing-library";
import { createSignal } from "solid-js";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { focusMode } = vi.hoisted(() => ({
  focusMode: { get: (): boolean => false },
}));
vi.mock("../../../../src/ts/states/test", () => ({
  isFocusMode: () => focusMode.get(),
}));

const { signedIn } = vi.hoisted(() => ({
  signedIn: { get: (): boolean => false },
}));
vi.mock("../../../../src/ts/auth/state", () => ({
  isAuthenticated: () => signedIn.get(),
}));

import { TribeRaceHeader } from "../../../../src/ts/components/pages/tribe/TribeRaceHeader";
import { setConfigStore } from "../../../../src/ts/config/store";
import * as TribeState from "../../../../src/ts/states/tribe";
import { ROOM_STATE } from "../../../../src/ts/tribe/types";
import {
  enterRoom,
  finishRace,
  firstTo3,
  health1000,
  makeUser,
  startRace,
} from "../../../__harness__/tribe-room";

function header(container: HTMLElement): string | undefined {
  return container
    .querySelector('[data-ui-element="tribeRaceHeader"]')
    ?.textContent?.replace(/\s+/g, " ")
    .trim();
}

const [isSignedIn, setSignedIn] = createSignal(false);
signedIn.get = isSignedIn;

describe("TribeRaceHeader", () => {
  beforeEach(() => {
    enterRoom([makeUser("a"), makeUser("b")], { tribeMode: firstTo3 });
  });

  it("titles a race outside a match a single race, with the room", () => {
    enterRoom([makeUser("a"), makeUser("b")]);
    startRace();
    const { container } = render(() => <TribeRaceHeader />);

    expect(header(container)).toContain("Single race");
    expect(header(container)).toContain("room · 2 players");
    expect(
      container.querySelector('[data-ui-element="tribeResultsTimer"]'),
    ).not.toBeNull();
  });

  it("titles a single race with its winner once over", () => {
    enterRoom([makeUser("a"), makeUser("b")]);
    startRace();
    const { container } = render(() => <TribeRaceHeader />);

    finishRace({ positions: { 1: [{ id: "b" }], 2: [{ id: "a" }] } });

    expect(header(container)).toContain("b wins the race!");
    expect(header(container)).toContain("room · 2 players");
  });

  it("shows the race being raced, then its winner", () => {
    TribeState.startMatch(["a", "b"]);
    startRace();
    const { container } = render(() => <TribeRaceHeader />);
    expect(header(container)).toContain("Race 1");

    finishRace({ positions: { 1: [{ id: "b" }] }, wins: { a: 0, b: 1 } });

    expect(header(container)).toContain("Race 1");
    expect(header(container)).toContain("first to 3 · b wins the race");
  });

  it("counts the match's races", () => {
    TribeState.startMatch(["a", "b"]);
    startRace();
    finishRace({ positions: { 1: [{ id: "a" }] }, wins: { a: 1, b: 0 } });
    startRace();
    const { container } = render(() => <TribeRaceHeader />);

    expect(header(container)).toContain("Race 2");
  });

  it("calls match point for those a win away", () => {
    TribeState.startMatch(["a", "b"]);
    startRace();
    finishRace({ positions: { 1: [{ id: "a" }] }, wins: { a: 2, b: 2 } });
    const { container } = render(() => <TribeRaceHeader />);

    expect(header(container)).toContain("Match point for a and b!");
  });

  it("shows the match's end and its winner", () => {
    TribeState.startMatch(["a", "b"]);
    startRace();
    finishRace({
      positions: { 1: [{ id: "b" }] },
      wins: { a: 2, b: 3 },
      matchOver: true,
    });
    const { container } = render(() => <TribeRaceHeader />);
    expect(header(container)).toContain("b wins the match!");
    expect(header(container)).toContain("first to 3 · race 1");
    expect(header(container)).not.toContain("Match point");

    // the last other member left between races: the server names the winner
    TribeState.startMatch(["a", "b"]);
    TribeState.endMatch(["a"]);
    expect(header(container)).toContain("a wins the match");
  });

  it("names the health mode", () => {
    enterRoom([makeUser("a"), makeUser("b")], { tribeMode: health1000 });
    TribeState.startMatch(["a", "b"]);
    startRace();
    const { container } = render(() => <TribeRaceHeader />);

    expect(header(container)).toContain("Race 1");
    expect(header(container)).toContain("health");
  });

  it("shows the race's damage multiplier in health mode, growing uncapped", () => {
    enterRoom([makeUser("a"), makeUser("b")], {
      tribeMode: {
        mode: "health",
        config: { health: 500, raceMultiplier: 0.4, secondsBetweenRace: 5 },
      },
    });
    TribeState.startMatch(["a", "b"]);
    startRace();
    const { container } = render(() => <TribeRaceHeader />);
    expect(header(container)).toContain("health · 1× damage");

    for (const [race, shown, colour] of [
      [2, "1.4×", ""],
      [3, "1.96×", "text-main"],
      [4, "2.74×", "text-error"],
      [5, "3.84×", "text-error"],
    ] as const) {
      finishRace({ health: { a: 400, b: 400 } });
      startRace();
      expect(header(container)).toContain(`Race ${race}`);
      expect(header(container)).toContain(`health · ${shown} damage`);
      expect(
        container.querySelector('[data-ui-element="tribeDamageMultiplier"]')
          ?.className,
      ).toBe(colour);
    }
  });

  it("titles a matchmaking race of one with its winner once over", () => {
    enterRoom([makeUser("a"), makeUser("b")], { type: "mm", queue: 3 });
    TribeState.startMatch(["a", "b"]);
    startRace();
    const { container } = render(() => <TribeRaceHeader />);
    expect(header(container)).toContain("Single race");

    finishRace({ positions: { 1: [{ id: "b" }] }, matchOver: true });
    expect(header(container)).toContain("b wins the race!");
  });

  it("says why a matchmaking race of one was cancelled", () => {
    enterRoom([makeUser("a"), makeUser("b")], { type: "mm", queue: 3 });
    TribeState.startMatch(["a", "b"]);
    startRace();
    finishRace({ matchOver: true });
    TribeState.endMatch([], "nobody_typed");
    const { container } = render(() => <TribeRaceHeader />);

    expect(header(container)).toContain("Race cancelled");
    expect(header(container)).toContain("everyone was afk");
  });

  it("starts counting from the server's races on joining mid-match", () => {
    enterRoom([makeUser("a"), makeUser("b")], {
      tribeMode: firstTo3,
      match: { members: ["a", "b"], wins: { a: 1, b: 1 }, races: 2 },
    });
    const { container } = render(() => <TribeRaceHeader />);

    expect(header(container)).toContain("Race 3");
  });

  it("counts the race start as a large number, then the time left to finish", () => {
    const timer = (container: HTMLElement): HTMLElement | null =>
      container.querySelector('[data-ui-element="tribeResultsTimer"]');
    const raceStart = (container: HTMLElement): HTMLElement | null =>
      container.querySelector('[data-ui-element="tribeLargeCountdown"]');
    enterRoom([makeUser("a"), makeUser("b")]);
    const { container } = render(() => <TribeRaceHeader />);
    expect(timer(container)).toHaveClass("opacity-0");
    expect(raceStart(container)).toHaveClass("opacity-0");

    // the race start as a large number, not the pill
    TribeState.setRaceCountdown("3");
    expect(raceStart(container)).not.toHaveClass("opacity-0");
    expect(raceStart(container)).toHaveTextContent(/^3$/);
    expect(timer(container)).toHaveClass("opacity-0");
    TribeState.setRaceCountdown(undefined);
    expect(raceStart(container)).toHaveClass("opacity-0");

    // the finish timer's label before anyone finishes: the hidden pill keeps
    // its text, so it doesn't widen and shift the fading number
    TribeState.setResultsTimer({
      label: "Time left for everyone to finish",
      value: undefined,
    });
    expect(timer(container)).not.toHaveTextContent("Time left");

    TribeState.setResultsTimer({
      label: "Time left for everyone to finish",
      value: "12",
    });
    expect(timer(container)).toHaveTextContent(
      "Time left for everyone to finish: 12s",
    );
    TribeState.setResultsTimer({ label: "", value: undefined });
  });

  it("says it waits for results while a racer's is missing", () => {
    enterRoom([makeUser("a"), makeUser("b")]);
    startRace();
    const { container } = render(() => <TribeRaceHeader />);
    const timer = container.querySelector(
      '[data-ui-element="tribeResultsTimer"]',
    );
    // the finish timer ran out: its last count is still set
    TribeState.setResultsTimer({
      label: "Time left for everyone to finish",
      value: "0",
    });

    TribeState.setRoomState(ROOM_STATE.RACE_AWAITING_RESULTS);
    expect(timer).toHaveTextContent(/^Waiting for everyone's results$/);
    expect(timer).not.toHaveClass("opacity-0");

    TribeState.setResultsTimer({ label: "", value: undefined });
    TribeState.setUserResult("a", undefined);
    expect(timer).not.toHaveClass("opacity-0");
    TribeState.setUserResult("b", undefined);
    expect(timer).toHaveClass("opacity-0");
  });

  it("with largeFinish, counts the time left to finish as a large number", () => {
    const timer = (container: HTMLElement): HTMLElement | null =>
      container.querySelector('[data-ui-element="tribeResultsTimer"]');
    const large = (container: HTMLElement): HTMLElement | null =>
      container.querySelector('[data-ui-element="tribeLargeCountdown"]');
    enterRoom([makeUser("a"), makeUser("b")]);
    startRace();
    TribeState.setRoomState(ROOM_STATE.RACE_ONE_FINISHED);
    TribeState.setResultsTimer({
      label: "Time left for everyone to finish",
      value: "12",
    });

    const typing = render(() => <TribeRaceHeader largeFinish />);
    expect(large(typing.container)).toHaveTextContent(/^12$/);
    expect(large(typing.container)).not.toHaveClass("opacity-0");
    expect(timer(typing.container)).toHaveClass("opacity-0");
    typing.unmount();

    // elsewhere (the results page): the labelled pill
    const results = render(() => <TribeRaceHeader />);
    expect(timer(results.container)).toHaveTextContent(
      "Time left for everyone to finish: 12s",
    );
    expect(large(results.container)).toHaveClass("opacity-0");
    TribeState.setResultsTimer({ label: "", value: undefined });
  });

  it("mutes in focus mode: the title and timer in sub, the subtitle faded", () => {
    enterRoom([makeUser("a"), makeUser("b")], { tribeMode: firstTo3 });
    TribeState.startMatch(["a", "b"]);
    startRace();
    const [isFocusMode] = createSignal(true);
    focusMode.get = isFocusMode;
    const { container } = render(() => <TribeRaceHeader mutesInFocus />);
    const root = container.querySelector('[data-ui-element="tribeRaceHeader"]');
    const [title, subtitle] = [...(root?.firstElementChild?.children ?? [])];

    expect(title).toHaveClass("text-sub");
    expect(subtitle).toHaveClass("text-sub", "opacity-25");
    expect(
      container.querySelector('[data-ui-element="tribeResultsTimer"]'),
    ).toHaveClass("bg-sub");
    focusMode.get = (): boolean => false;
  });

  it("says why a match was cancelled", () => {
    TribeState.startMatch(["a", "b"]);
    startRace();
    finishRace({ positions: {}, wins: { a: 0, b: 0 }, matchOver: true });
    TribeState.endMatch([], "everyone_afk");
    const { container } = render(() => <TribeRaceHeader />);

    expect(header(container)).toContain("Match cancelled");
    expect(header(container)).toContain(
      "first to 3 · race 1 · everyone was afk",
    );
  });

  it("says a matchmaking room found a match, then to get ready", () => {
    enterRoom([makeUser("a"), makeUser("b")], {
      type: "mm",
      name: "short quotes",
      state: "RACE_COUNTDOWN",
      tribeMode: firstTo3,
    });
    TribeState.setRaceCountdown("9");
    const { container } = render(() => <TribeRaceHeader />);
    expect(header(container)).toContain("Match found");
    expect(header(container)).toContain(
      "short quotes · 2 players · waiting 0:00",
    );

    TribeState.setRaceCountdown("5");
    expect(header(container)).toContain("Get ready!");
    expect(header(container)).not.toContain("waiting");
    TribeState.setRaceCountdown(undefined);
  });

  it("says to type while a practice is ready", () => {
    enterRoom([makeUser("a")], {
      type: "mm",
      name: "short quotes",
      state: "RACE_COUNTDOWN",
      tribeMode: firstTo3,
    });
    TribeState.setPracticeShown(true);
    const { container } = render(() => <TribeRaceHeader />);
    expect(header(container)).toContain(
      "short quotes · 1 player · waiting 0:00 · type to practice",
    );

    TribeState.setPracticeShown(false);
    expect(header(container)).not.toContain("type to practice");
  });

  it("says a practice won't be saved", () => {
    enterRoom([makeUser("a")], {
      type: "mm",
      name: "short quotes",
      state: "RACE_COUNTDOWN",
      tribeMode: firstTo3,
    });
    TribeState.setPracticeShown(true);
    const { container } = render(() => <TribeRaceHeader />);
    const text = "saving disabled in the settings";
    // a guest has nothing saved anyway
    expect(header(container)).not.toContain(text);

    setSignedIn(true);
    expect(header(container)).toContain(`type to practice (${text})`);
    setConfigStore("tribeSavePractice", true);
    expect(header(container)).toMatch(/type to practice$/);
    setConfigStore("resultSaving", false);
    expect(header(container)).toContain(`type to practice (${text})`);
    setConfigStore("resultSaving", true);

    setConfigStore("tribeSavePractice", false);
    setSignedIn(false);
  });

  it("says get ready only once the race's test replaced the practice", () => {
    enterRoom([makeUser("a"), makeUser("b")], {
      type: "mm",
      name: "short quotes",
      state: "RACE_COUNTDOWN",
      tribeMode: firstTo3,
    });
    TribeState.setPracticeShown(true);
    TribeState.setRaceCountdown("5");
    const { container } = render(() => <TribeRaceHeader />);
    expect(header(container)).toContain("Match found");

    TribeState.setPracticeShown(false);
    expect(header(container)).toContain("Get ready!");
    TribeState.setRaceCountdown(undefined);
  });

  it("hides a matchmaking room's held countdown while alone", () => {
    enterRoom([makeUser("a")], {
      type: "mm",
      name: "short quotes",
      state: "RACE_COUNTDOWN",
      tribeMode: firstTo3,
    });
    TribeState.setRaceCountdown("10");
    const { container } = render(() => <TribeRaceHeader />);

    expect(header(container)).toContain("Looking for players");
    expect(header(container)).toContain("1 player");
    expect(header(container)).not.toContain("10");
    TribeState.setRaceCountdown(undefined);
  });
});
