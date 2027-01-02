import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getPresets: vi.fn(),
  applyPreset: vi.fn(),
  showModal: vi.fn(),
}));

vi.mock("../../../src/ts/queries/presets", () => ({
  getPresets: mocks.getPresets,
}));
vi.mock("../../../src/ts/config/presets", () => ({
  applyPreset: mocks.applyPreset,
}));
vi.mock("../../../src/ts/states/modals", () => ({
  showModal: mocks.showModal,
}));
vi.mock("../../../src/ts/auth/state", () => ({
  isAuthenticated: () => true,
}));

import commands from "../../../src/ts/commandline/lists/presets";
import type { Command } from "../../../src/ts/commandline/types";

function openList(): Command[] {
  const subgroup = commands[0]?.subgroup;
  subgroup?.beforeList?.();
  return subgroup?.list ?? [];
}

describe("presets command list", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("offers to create a preset when there are none", () => {
    mocks.getPresets.mockReturnValue([]);

    const list = openList();
    expect(list.map((it) => it.id)).toEqual(["createPreset"]);

    list[0]?.exec?.({});
    expect(mocks.showModal).toHaveBeenCalledWith("AddPresetModal");
  });

  it("lists presets before the create command", () => {
    mocks.getPresets.mockReturnValue([{ _id: "one", name: "practice" }]);

    expect(openList().map((it) => it.id)).toEqual([
      "applyPresetone",
      "createPreset",
    ]);
  });
});
