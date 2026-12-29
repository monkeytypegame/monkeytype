import { fireEvent, render, screen } from "@solidjs/testing-library";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { getOverview, watchRoom } = vi.hoisted(() => ({
  getOverview: vi.fn(),
  watchRoom: vi.fn(),
}));
vi.mock("../../../../src/ts/tribe/tribe", () => ({ watchRoom }));
vi.mock("../../../../src/ts/tribe/tribe-admin", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  getOverview,
}));
vi.mock("../../../../src/ts/components/pages/404Page", () => ({
  NotFoundPage: () => <div>not found</div>,
}));

import { TribeAdminPage } from "../../../../src/ts/components/pages/tribe-admin/TribeAdminPage";
import { AdminTicketError } from "../../../../src/ts/tribe/tribe-admin";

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
    fireEvent.click(screen.getByText("watch"));
    expect(watchRoom).toHaveBeenCalledWith("abc123");
    await tick(5000);
    expect(screen.getByRole("alert")).toHaveTextContent("Couldn't reach");
    expect(screen.getByText("Friday races")).toBeInTheDocument();
  });
});
