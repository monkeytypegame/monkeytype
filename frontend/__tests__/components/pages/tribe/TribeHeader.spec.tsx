import { render } from "@solidjs/testing-library";
import { createSignal } from "solid-js";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { focusMode } = vi.hoisted(() => ({
  focusMode: { get: (): boolean => false },
}));
vi.mock("../../../../src/ts/states/test", () => ({
  isFocusMode: () => focusMode.get(),
}));

import { TribeHeader } from "../../../../src/ts/components/pages/tribe/TribeHeader";

function parts(container: HTMLElement): Element[] {
  return [...(container.firstElementChild?.firstElementChild?.children ?? [])];
}

describe("TribeHeader", () => {
  let focus: (value: boolean) => void;
  beforeEach(() => {
    const [isFocusMode, setFocusMode] = createSignal(false);
    focusMode.get = isFocusMode;
    focus = setFocusMode;
  });

  it("shows the title, subtitle and right side", () => {
    const { container } = render(() => (
      <TribeHeader
        title="Room"
        subtitle="2 players"
        right={() => <span>icon</span>}
      />
    ));
    const [title, subtitle] = parts(container);

    expect(title).toHaveTextContent("Room");
    expect(subtitle).toHaveTextContent("2 players");
    expect(container).toHaveTextContent("icon");
  });

  it("mutes in focus mode when it reacts to it, and tells the right side", () => {
    const { container } = render(() => (
      <TribeHeader
        mutesInFocus
        title="Race 1"
        subtitle="health"
        right={(muted) => <span data-muted={String(muted())} />}
      />
    ));
    const [title, subtitle] = parts(container);
    expect(title).toHaveClass("text-text");

    focus(true);

    expect(title).toHaveClass("text-sub");
    expect(subtitle).toHaveClass("opacity-25");
    expect(container.querySelector("[data-muted]")).toHaveAttribute(
      "data-muted",
      "true",
    );
  });

  it("stays as it is in focus mode by default", () => {
    focus(true);
    const { container } = render(() => (
      <TribeHeader title="Welcome" subtitle="online 3" />
    ));
    const [title, subtitle] = parts(container);

    expect(title).toHaveClass("text-text");
    expect(subtitle).not.toHaveClass("opacity-25");
  });
});
