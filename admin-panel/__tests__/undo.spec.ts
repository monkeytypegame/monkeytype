import { AdminLevel } from "@monkeytype/schemas/admin";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AuditEntry } from "@monkeytype/contracts/admin";

vi.mock("../src/lib/api", () => ({
  api: { setBanned: vi.fn(), updateConfiguration: vi.fn(), addPsa: vi.fn() },
}));
vi.mock("../src/lib/session", () => ({ getSession: vi.fn() }));
import { api } from "../src/lib/api";
import { setMe } from "../src/lib/me";
import { getUndo } from "../src/lib/undo";

const entry = (data: Partial<AuditEntry>): AuditEntry => ({
  _id: "1",
  timestamp: 1,
  actor: "Jack",
  action: "setBanned",
  success: true,
  target: ["uid"],
  changes: [{ field: "banned", from: false, to: true }],
  ...data,
});
const signIn = (level: AdminLevel): void =>
  void setMe({ _id: "1", name: "Jack", level });

describe("getUndo", () => {
  beforeEach(() => signIn("owner"));

  it("sends the old values", () => {
    void getUndo(entry({}))?.();
    expect(api.setBanned).toHaveBeenCalledWith({
      params: { uid: "uid" },
      body: { banned: false },
    });

    const changes = [{ field: "users.signUp", from: true, to: false }];
    void getUndo(
      entry({ action: "updateConfiguration", target: [], changes }),
    )?.();
    expect(api.updateConfiguration).toHaveBeenCalledWith({
      body: { configuration: { users: { signUp: true } } },
    });
  });

  it("isn't offered for failed or final actions, or without the level", () => {
    expect(getUndo(entry({ success: false }))).toBeNull();
    expect(getUndo(entry({ action: "deleteUser" }))).toBeNull();
    signIn("moderator");
    expect(
      getUndo(entry({ action: "updateConfiguration", target: [] })),
    ).toBeNull();
  });

  it("adds a level to an old psa", () => {
    const from = { message: "hi" };
    void getUndo(
      entry({ action: "deletePsa", changes: [{ field: "psa", from }] }),
    )?.();
    expect(api.addPsa).toHaveBeenCalledWith({
      body: { message: "hi", level: 0 },
    });
  });

  it("isn't offered if the old value was removed from the log", () => {
    const changes = [{ field: "note", from: "key [removed]", to: "" }];
    expect(getUndo(entry({ action: "setNote", changes }))).toBeNull();
  });
});
