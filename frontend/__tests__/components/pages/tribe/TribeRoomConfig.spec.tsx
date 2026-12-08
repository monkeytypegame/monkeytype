import { render } from "@solidjs/testing-library";
import { userEvent } from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { showCommandlineMock, updateTribeModeMock } = vi.hoisted(() => ({
  showCommandlineMock: vi.fn(),
  updateTribeModeMock: vi.fn(),
}));
vi.mock("../../../../src/ts/states/commandline", () => ({
  showCommandline: showCommandlineMock,
}));
vi.mock("../../../../src/ts/tribe/tribe-socket", () => ({
  default: { out: { room: { updateTribeMode: updateTribeModeMock } } },
}));

import {
  firstToSubgroup,
  healthMultiplierSubgroup,
  healthRaceMultiplierSubgroup,
  healthSubgroup,
  secondsBetweenRaceSubgroup,
  tribeModeSubgroup,
} from "../../../../src/ts/commandline/lists/tribe-mode";
import {
  Command,
  CommandsSubgroup,
} from "../../../../src/ts/commandline/types";
import { TribeRoomConfig } from "../../../../src/ts/components/pages/tribe/TribeRoomConfig";
import {
  enterRoom,
  firstTo3,
  health1000,
  makeUser,
} from "../../../__harness__/tribe-room";

const config = {
  mode: "time",
  time: 15,
  difficulty: "normal",
  language: "english",
  punctuation: false,
  numbers: false,
  funbox: [],
  lazyMode: false,
  stopOnError: "off",
  minWpm: "off",
  minAcc: "off",
  minBurst: "off",
};

function enterLobby(tribeMode = firstTo3): void {
  enterRoom([makeUser("a", { isLeader: true })], {
    state: "LOBBY",
    tribeMode,
    config: config as never,
  });
}

function item(label: string): HTMLElement | null {
  return document.body.querySelector(`[aria-label="${label}"]`);
}

function command(subgroup: CommandsSubgroup, display: string): Command {
  const found = subgroup.list.find((c) => c.display === display);
  if (found === undefined) throw new Error(`no command ${display}`);
  return found;
}

describe("TribeRoomConfig tribe mode items", () => {
  beforeEach(() => {
    showCommandlineMock.mockClear();
    updateTribeModeMock.mockClear();
  });

  it("only shows tribe mode in single", () => {
    enterLobby({ mode: "single" });
    render(() => <TribeRoomConfig />);

    expect(item("Tribe mode")).toHaveTextContent("single");
    expect(item("First to")).toBeNull();
    expect(item("Seconds between races")).toBeNull();
    expect(item("Health")).toBeNull();
  });

  it("shows the health settings in health", () => {
    enterLobby(health1000);
    render(() => <TribeRoomConfig />);

    expect(item("Tribe mode")).toHaveTextContent("health");
    expect(item("Health")).toHaveTextContent("1000");
    expect(item("Damage multiplier")).toHaveTextContent("1x");
    expect(item("Race multiplier")).toHaveTextContent("0.1x");
    expect(item("Seconds between races")).toHaveTextContent("10s");
    expect(item("First to")).toBeNull();
  });

  it("opens the matching health commandline menu", async () => {
    enterLobby(health1000);
    render(() => <TribeRoomConfig />);

    for (const [label, subgroup] of [
      ["Health", healthSubgroup],
      ["Damage multiplier", healthMultiplierSubgroup],
      ["Race multiplier", healthRaceMultiplierSubgroup],
      ["Seconds between races", secondsBetweenRaceSubgroup],
    ] as const) {
      await userEvent.click(item(label) as HTMLElement);
      expect(showCommandlineMock).toHaveBeenLastCalledWith({
        subgroupOverride: subgroup,
      });
    }
  });

  it("shows first to and seconds between races in first to", () => {
    enterLobby();
    render(() => <TribeRoomConfig />);

    expect(item("Tribe mode")).toHaveTextContent("first to");
    expect(item("First to")).toHaveTextContent("3");
    expect(item("Seconds between races")).toHaveTextContent("10s");
  });

  it("opens the matching commandline menu", async () => {
    enterLobby();
    render(() => <TribeRoomConfig />);

    for (const [label, subgroup] of [
      ["Tribe mode", tribeModeSubgroup],
      ["First to", firstToSubgroup],
      ["Seconds between races", secondsBetweenRaceSubgroup],
    ] as const) {
      await userEvent.click(item(label) as HTMLElement);
      expect(showCommandlineMock).toHaveBeenLastCalledWith({
        subgroupOverride: subgroup,
      });
    }
  });
});

describe("tribe mode commands", () => {
  beforeEach(() => {
    updateTribeModeMock.mockClear();
  });

  it("switching to first to fills in the defaults", () => {
    enterLobby({ mode: "single" });
    command(tribeModeSubgroup, "first to").exec?.({});
    expect(updateTribeModeMock).toHaveBeenCalledWith({
      mode: "firstTo",
      config: { firstTo: 3, secondsBetweenRace: 3 },
    });
  });

  it("first to and seconds keep the rest of the config", () => {
    enterLobby({
      mode: "firstTo",
      config: { firstTo: 5, secondsBetweenRace: 20 },
    });
    expect(firstToSubgroup.list.map((c) => c.display)).toEqual([
      "2",
      "3",
      "4",
      "5",
      "6",
      "7",
      "8",
      "9",
      "10",
    ]);
    command(firstToSubgroup, "7").exec?.({});
    expect(updateTribeModeMock).toHaveBeenLastCalledWith({
      mode: "firstTo",
      config: { firstTo: 7, secondsBetweenRace: 20 },
    });
    command(secondsBetweenRaceSubgroup, "30").exec?.({});
    expect(updateTribeModeMock).toHaveBeenLastCalledWith({
      mode: "firstTo",
      config: { firstTo: 5, secondsBetweenRace: 30 },
    });
    expect(command(secondsBetweenRaceSubgroup, "custom...").active?.()).toBe(
      true,
    );
  });

  it("switching to health fills in the defaults", () => {
    enterLobby({ mode: "single" });
    command(tribeModeSubgroup, "health").exec?.({});
    expect(updateTribeModeMock).toHaveBeenCalledWith({
      mode: "health",
      config: {
        health: 500,
        multiplier: 1,
        raceMultiplier: 0.1,
        secondsBetweenRace: 3,
      },
    });
  });

  it("health settings keep the rest of the config", () => {
    enterLobby(health1000);
    expect(healthSubgroup.list.map((c) => c.display)).toEqual([
      "250",
      "500",
      "1000",
      "2000",
      "custom...",
    ]);
    expect(healthMultiplierSubgroup.list.map((c) => c.display)).toEqual([
      "0.5",
      "1",
      "2",
      "custom...",
    ]);
    expect(healthRaceMultiplierSubgroup.list.map((c) => c.display)).toEqual([
      "0",
      "0.1",
      "0.25",
      "0.5",
      "custom...",
    ]);
    const rest = {
      health: 1000,
      multiplier: 1,
      raceMultiplier: 0.1,
      secondsBetweenRace: 10,
    };
    command(healthSubgroup, "2000").exec?.({});
    expect(updateTribeModeMock).toHaveBeenLastCalledWith({
      mode: "health",
      config: { ...rest, health: 2000 },
    });
    // exec gets the input after validation, converted to a number
    command(healthMultiplierSubgroup, "custom...").exec?.({
      input: 3.5 as never,
    });
    expect(updateTribeModeMock).toHaveBeenLastCalledWith({
      mode: "health",
      config: { ...rest, multiplier: 3.5 },
    });
    command(healthRaceMultiplierSubgroup, "0.25").exec?.({});
    expect(updateTribeModeMock).toHaveBeenLastCalledWith({
      mode: "health",
      config: { ...rest, raceMultiplier: 0.25 },
    });
    command(secondsBetweenRaceSubgroup, "30").exec?.({});
    expect(updateTribeModeMock).toHaveBeenLastCalledWith({
      mode: "health",
      config: { ...rest, secondsBetweenRace: 30 },
    });
    expect(command(healthSubgroup, "1000").active?.()).toBe(true);
    expect(command(healthSubgroup, "custom...").active?.()).toBe(false);
  });
});
