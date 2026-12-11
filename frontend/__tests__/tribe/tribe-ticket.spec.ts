import { beforeEach, describe, expect, it, vi } from "vitest";

const { getTribeTicketMock, userData } = vi.hoisted(() => ({
  getTribeTicketMock: vi.fn(),
  userData: {
    current: undefined as
      | {
          name: string;
          discordId?: string;
          discordAvatar?: string;
          tribeTicket?: string;
        }
      | undefined,
  },
}));

vi.mock("../../src/ts/ape", () => ({
  default: { users: { getTribeTicket: getTribeTicketMock } },
}));
vi.mock("../../src/ts/queries/user", () => ({
  getUserData: () => userData.current,
}));

/** An unsigned ticket with these claims: the client only reads them. */
function ticket(claims: Record<string, unknown>): string {
  const encode = (value: unknown): string =>
    btoa(JSON.stringify(value))
      .replace(/\+/g, "-")
      .replace(/\//g, "_")
      .replace(/=+$/, "");
  return `${encode({ alg: "ES384" })}.${encode(claims)}.signature`;
}

const inAnHour = (): number => Math.floor(Date.now() / 1000) + 3600;

describe("getTribeTicket", () => {
  beforeEach(async () => {
    vi.resetModules();
    getTribeTicketMock.mockReset();
  });

  async function getTribeTicket(): Promise<string | undefined> {
    const module = await import("../../src/ts/tribe/tribe-ticket");
    return module.getTribeTicket();
  }

  function fresh(value: string | undefined): void {
    getTribeTicketMock.mockResolvedValue({
      status: 200,
      body: { data: value === undefined ? {} : { ticket: value } },
    });
  }

  it("is undefined when signed out", async () => {
    userData.current = undefined;
    await expect(getTribeTicket()).resolves.toBeUndefined();
    expect(getTribeTicketMock).not.toHaveBeenCalled();
  });

  it("is undefined, without asking, when user data has no ticket", async () => {
    userData.current = { name: "Bob" };
    await expect(getTribeTicket()).resolves.toBeUndefined();
    expect(getTribeTicketMock).not.toHaveBeenCalled();
  });

  it("uses user data's ticket while it's valid and current", async () => {
    const current = ticket({
      exp: inAnHour(),
      name: "Bob",
      discordId: "123456789012345678",
      discordAvatar: "a".repeat(32),
    });
    userData.current = {
      name: "Bob",
      discordId: "123456789012345678",
      discordAvatar: "a".repeat(32),
      tribeTicket: current,
    };

    await expect(getTribeTicket()).resolves.toBe(current);
    expect(getTribeTicketMock).not.toHaveBeenCalled();
  });

  it("fetches a fresh one when it expires within a minute", async () => {
    userData.current = {
      name: "Bob",
      tribeTicket: ticket({
        exp: Math.floor(Date.now() / 1000) + 30,
        name: "Bob",
      }),
    };
    fresh("fresh");

    await expect(getTribeTicket()).resolves.toBe("fresh");
  });

  it("fetches a fresh one after a name change", async () => {
    userData.current = {
      name: "Robert",
      tribeTicket: ticket({ exp: inAnHour(), name: "Bob" }),
    };
    fresh("fresh");

    await expect(getTribeTicket()).resolves.toBe("fresh");
  });

  it("fetches a fresh one after linking discord", async () => {
    userData.current = {
      name: "Bob",
      discordId: "123456789012345678",
      discordAvatar: "a".repeat(32),
      tribeTicket: ticket({ exp: inAnHour(), name: "Bob" }),
    };
    fresh("fresh");

    await expect(getTribeTicket()).resolves.toBe("fresh");
  });

  it("keeps the fresh one for the next connect", async () => {
    userData.current = {
      name: "Robert",
      tribeTicket: ticket({ exp: inAnHour(), name: "Bob" }),
    };
    const refreshed = ticket({ exp: inAnHour(), name: "Robert" });
    fresh(refreshed);
    const module = await import("../../src/ts/tribe/tribe-ticket");

    await expect(module.getTribeTicket()).resolves.toBe(refreshed);
    await expect(module.getTribeTicket()).resolves.toBe(refreshed);
    expect(getTribeTicketMock).toHaveBeenCalledTimes(1);
  });

  it("is undefined when the refresh fails", async () => {
    userData.current = {
      name: "Robert",
      tribeTicket: ticket({ exp: inAnHour(), name: "Bob" }),
    };
    getTribeTicketMock.mockResolvedValue({ status: 429, body: {} });

    await expect(getTribeTicket()).resolves.toBeUndefined();
  });
});
