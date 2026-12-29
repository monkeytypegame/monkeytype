import { fireEvent, render, screen } from "@solidjs/testing-library";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { getOverview, getRoomDebug, runAction, watchRoom } = vi.hoisted(() => ({
  getOverview: vi.fn(),
  getRoomDebug: vi.fn(),
  runAction: vi.fn(),
  watchRoom: vi.fn(),
}));
vi.mock("../../../../src/ts/tribe/tribe", () => ({ watchRoom }));
vi.mock("../../../../src/ts/tribe/tribe-admin", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  getOverview,
  getRoomDebug,
  runAction,
}));
vi.mock("../../../../src/ts/components/pages/404Page", () => ({
  NotFoundPage: () => <div>not found</div>,
}));

import { TribeAdminPage } from "../../../../src/ts/components/pages/tribe-admin/TribeAdminPage";
import { AdminTicketError } from "../../../../src/ts/tribe/tribe-admin";
import { debugRoom } from "../../../__testData__/tribe-admin";

const tick = async (ms = 0): Promise<unknown> =>
  vi.advanceTimersByTimeAsync(ms);

describe("TribeAdminPage", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    getOverview.mockReset();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("is the 404 page for everyone but admins, and stops asking", async () => {
    getOverview.mockRejectedValue(new AdminTicketError("no permission", 403));
    render(() => <TribeAdminPage />);
    // nothing gives it away meanwhile
    expect(screen.queryByText("Tribe admin")).toBeNull();
    await tick();
    expect(screen.getByText("not found")).toBeInTheDocument();
    expect(screen.queryByText("Tribe admin")).toBeNull();
    await tick(20_000);
    expect(getOverview).toHaveBeenCalledTimes(1);
  });

  it("asks again when rate limited, without giving itself away", async () => {
    getOverview
      .mockRejectedValueOnce(new AdminTicketError("too many", 429))
      .mockRejectedValue(new AdminTicketError("no permission", 403));
    render(() => <TribeAdminPage />);
    await tick();
    expect(screen.queryByText("Tribe admin")).toBeNull();
    await tick(5000);
    expect(screen.getByText("not found")).toBeInTheDocument();
  });

  it("shows an admin the rooms, and errors without losing them", async () => {
    getOverview
      .mockResolvedValueOnce({
        now: 0,
        rooms: [
          {
            id: "abc123",
            name: "Friday races",
            type: "custom",
            isPrivate: true,
            state: "LOBBY",
            players: [],
          },
        ],
        roomless: [],
      })
      .mockRejectedValue(new Error("Couldn't reach the tribe server"));
    render(() => <TribeAdminPage />);
    await tick();
    expect(screen.getByText("Tribe admin")).toBeInTheDocument();
    expect(screen.getByText("Friday races")).toBeInTheDocument();
    await tick(5000);
    expect(screen.getByRole("alert")).toHaveTextContent("Couldn't reach");
    expect(screen.getByText("Friday races")).toBeInTheDocument();
  });

  it("opens a room's debug data, kept once the room closed", async () => {
    getOverview.mockResolvedValue({
      now: 0,
      rooms: [
        {
          id: "abc123",
          name: "Friday races",
          type: "custom",
          isPrivate: true,
          state: "LOBBY",
          players: [],
        },
      ],
      roomless: [],
    });
    getRoomDebug
      .mockResolvedValueOnce(debugRoom)
      .mockRejectedValue(new Error("The room is closed"));
    render(() => <TribeAdminPage />);
    await tick();
    // anywhere on the row
    fireEvent.click(screen.getByText("private"));
    await tick();
    expect(getRoomDebug).toHaveBeenCalledWith("abc123");
    expect(screen.getByText("RACE_ONGOING for 1m")).toBeInTheDocument();
    expect(screen.getByText("40 ms (worst 95)")).toBeInTheDocument();
    expect(screen.getByText("ann joined")).toBeInTheDocument();
    fireEvent.click(screen.getByText("watch"));
    expect(watchRoom).toHaveBeenCalledWith("abc123");

    expect(screen.getByText("word 21, letter 3")).toBeInTheDocument();

    expect(screen.getByText("a <b> c")).toBeInTheDocument();
    const input = screen.getByLabelText("Chat message");
    fireEvent.input(input, { target: { value: " hello " } });
    runAction.mockRejectedValueOnce(new Error("no"));
    fireEvent.submit(input);
    await tick();
    expect(input).toHaveValue(" hello ");
    fireEvent.submit(input);
    await tick();
    expect(runAction).toHaveBeenLastCalledWith({
      path: "chat",
      body: { roomId: "abc123", message: "hello" },
    });
    expect(input).toHaveValue("");

    await tick(1000);
    expect(screen.getByRole("alert")).toHaveTextContent("The room is closed");
    expect(screen.getByText("ann joined")).toBeInTheDocument();
    // the list waits meanwhile
    await tick(10_000);
    expect(getOverview).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByText("all rooms"));
    await tick();
    expect(getOverview).toHaveBeenCalledTimes(2);
    expect(screen.queryByText("ann joined")).toBeNull();
  });
});
