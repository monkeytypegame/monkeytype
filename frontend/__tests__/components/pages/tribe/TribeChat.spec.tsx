import "../../../__harness__/mock-static";
import { render, screen } from "@solidjs/testing-library";
import { beforeAll, describe, expect, it, vi } from "vitest";

import { TribeChat } from "../../../../src/ts/components/pages/tribe/TribeChat";
import { addChatMessage } from "../../../../src/ts/states/tribe";
import { enterRoom, makeUser } from "../../../__harness__/tribe-room";

describe("TribeChat", () => {
  beforeAll(() => {
    vi.stubGlobal(
      "ResizeObserver",
      class {
        observe(): void {
          //
        }
        disconnect(): void {
          //
        }
      },
    );
  });

  it("reads new messages out and names its input", () => {
    enterRoom([makeUser("a"), makeUser("b")]);
    render(() => <TribeChat isActive />);
    const log = screen.getByRole("log", { name: "Chat" });
    expect(log).toHaveAttribute("aria-live", "polite");
    expect(
      screen.getByRole("textbox", { name: "Chat message" }),
    ).toBeInTheDocument();

    addChatMessage({
      isSystem: false,
      socketId: "b",
      author: "b",
      html: "hello",
    });
    expect(log).toHaveTextContent("b:hello");
  });
});
