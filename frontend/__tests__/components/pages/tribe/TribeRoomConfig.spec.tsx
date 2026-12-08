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
  secondsBetweenRaceSubgroup,
  tribeModeSubgroup,
} from "../../../../src/ts/commandline/lists/tribe-mode";
import {
  Command,
  CommandsSubgroup,
} from "../../../../src/ts/commandline/types";
import { TribeRoomConfig } from "../../../../src/ts/components/pages/tribe/TribeRoomConfig";
import { enterRoom, firstTo3, makeUser } from "../../../__harness__/tribe-room";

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
      config: { firstTo: 3, secondsBetweenRace: 10 },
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
});
