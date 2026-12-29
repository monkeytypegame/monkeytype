import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { getTribeTicket, getUserId } = vi.hoisted(() => ({
  getTribeTicket: vi.fn(),
  getUserId: vi.fn(),
}));
vi.mock("../../src/ts/auth/state", () => ({ getUserId }));
vi.mock("../../src/ts/ape", () => ({ default: { admin: { getTribeTicket } } }));

import type { AdminPlayer, AdminRoom } from "../../src/ts/tribe/tribe-admin";
import {
  formatShortDuration,
  searchRooms,
} from "../../src/ts/tribe/tribe-admin";

const overview = { now: 1, rooms: [], roomless: [] };

describe("requests", () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    vi.resetModules();
    vi.useFakeTimers();
    vi.stubGlobal("fetch", fetchMock);
    fetchMock
      .mockReset()
      .mockImplementation(async () => Response.json(overview));
    getUserId.mockReset().mockReturnValue("admin");
    getTribeTicket
      .mockReset()
      .mockResolvedValue({ status: 200, body: { data: { ticket: "t" } } });
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  // fresh: the module keeps the ticket
  const load = async (): Promise<
    typeof import("../../src/ts/tribe/tribe-admin")
  > => import("../../src/ts/tribe/tribe-admin");

  it("sends the ticket, and gets a new one before it expires", async () => {
    const { getOverview, runAction } = await load();
    await expect(getOverview()).resolves.toEqual(overview);
    await runAction({ path: "kick", body: { userId: "a" } });
    expect(getTribeTicket).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenLastCalledWith(
      expect.stringMatching(/\/admin\/kick$/),
      expect.objectContaining({
        method: "POST",
        body: '{"userId":"a"}',
        headers: expect.objectContaining({ Authorization: "Bearer t" }),
      }),
    );

    vi.advanceTimersByTime(4 * 60 * 1000);
    await getOverview();
    expect(getTribeTicket).toHaveBeenCalledTimes(2);
  });

  it("never uses one user's ticket for the next to sign in", async () => {
    const { getOverview } = await load();
    getUserId.mockReturnValue("admin");
    await getOverview();
    getUserId.mockReturnValue("someone else");
    getTribeTicket.mockResolvedValue({
      status: 403,
      body: { message: "You don't have permission to do this." },
    });
    await expect(getOverview()).rejects.toThrow("You don't have permission");
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("drops a ticket that arrives after its user signed out", async () => {
    const { getOverview } = await load();
    getUserId.mockReturnValueOnce("admin").mockReturnValue(null);
    await expect(getOverview()).rejects.toThrow("Signed out meanwhile");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("asks for a new ticket after the server refused one", async () => {
    const { getOverview } = await load();
    fetchMock.mockResolvedValueOnce(
      Response.json({ message: "Not an admin" }, { status: 401 }),
    );
    await expect(getOverview()).rejects.toThrow("Not an admin");
    await getOverview();
    expect(getTribeTicket).toHaveBeenCalledTimes(2);
  });

  it("asks the tribe server nothing without a ticket", async () => {
    const { getOverview } = await load();
    getTribeTicket.mockResolvedValue({
      status: 403,
      body: { message: "You don't have permission to do this." },
    });
    await expect(getOverview()).rejects.toThrow("You don't have permission");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("says when the server can't be reached or answers something odd", async () => {
    const { getOverview } = await load();
    fetchMock.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    await expect(getOverview()).rejects.toThrow("Couldn't reach");
    fetchMock.mockResolvedValueOnce(new Response("<html>", { status: 502 }));
    await expect(getOverview()).rejects.toThrow("answered with 502");
    fetchMock.mockResolvedValueOnce(Response.json({ rooms: 1 }));
    await expect(getOverview()).rejects.toThrow("don't match versions");
  });
});

describe("searchRooms", () => {
  const player = (name: string): AdminPlayer => ({
    id: name,
    name,
    isGuest: false,
    isLeader: false,
    isSpectating: false,
    isQueued: false,
    connectedAt: 0,
  });
  const room = (id: string, name: string, players: string[]): AdminRoom => ({
    id,
    name,
    type: "custom",
    isPrivate: false,
    state: "LOBBY",
    players: players.map(player),
  });
  const rooms = [
    room("abc123", "Friday races", ["Ann", "Bob"]),
    room("def456", "Bob's room", ["Cid", "Dee"]),
  ];
  const search = (text: string): string[] =>
    searchRooms(rooms, text).map((it) => it.id);

  it("finds rooms by their name, code and players", () => {
    expect(search("bob")).toEqual(["abc123", "def456"]);
    expect(search(" ABC1 ")).toEqual(["abc123"]);
    expect(search("dee")).toEqual(["def456"]);
    expect(search("nobody")).toEqual([]);
    expect(search("")).toHaveLength(2);
  });
});

it("formats short durations", () => {
  expect([-5, 45_000, 720_000, 11_100_000].map(formatShortDuration)).toEqual([
    "0s",
    "45s",
    "12m",
    "3h 5m",
  ]);
});
