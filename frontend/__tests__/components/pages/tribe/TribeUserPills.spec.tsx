import "../../../__harness__/mock-static";
import { render, screen } from "@solidjs/testing-library";
import { describe, expect, it } from "vitest";

import { TribeUserPills } from "../../../../src/ts/components/pages/tribe/TribeUserPills";
import { enterRoom, makeUser } from "../../../__harness__/tribe-room";

describe("TribeUserPills", () => {
  it("shows a signed-in player's discord avatar, a guest the icon", () => {
    enterRoom([
      makeUser("a", {
        discordId: "123456789012345678",
        discordAvatar: "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
      }),
      makeUser("b"),
    ]);
    const { container } = render(() => <TribeUserPills />);
    const images = [...container.querySelectorAll("img")];

    expect(images).toHaveLength(1);
    expect(images[0]?.getAttribute("src")).toContain(
      "avatars/123456789012345678/aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa.png",
    );
  });

  it("says whose settings the leader's cog opens, and who leads", () => {
    enterRoom([makeUser("a", { isLeader: true }), makeUser("b")]);
    render(() => <TribeUserPills />);

    expect(
      screen.getByRole("button", { name: "Settings for b" }),
    ).toBeInTheDocument();
    expect(screen.getAllByRole("button")).toHaveLength(1);
    expect(screen.getByText("(leader)")).toBeInTheDocument();
  });
});
