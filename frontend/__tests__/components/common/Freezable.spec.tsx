import { render } from "@solidjs/testing-library";
import { batch, createSignal, onCleanup } from "solid-js";
import { describe, expect, it, vi } from "vitest";

import { Freezable } from "../../../src/ts/components/common/Freezable";
import { createTrigger } from "../../../src/ts/hooks/createTrigger";

function setup(): {
  container: HTMLElement;
  setText: (text: string) => void;
  freeze: () => void;
  cleanup: ReturnType<typeof vi.fn>;
  unmount: () => void;
} {
  const [getText, setText] = createSignal("a");
  const [track, freeze] = createTrigger();
  const cleanup = vi.fn();
  const { container, unmount } = render(() => (
    <Freezable freeze={track}>
      {(() => {
        onCleanup(cleanup);
        return <span>{getText()}</span>;
      })()}
    </Freezable>
  ));
  return { container, setText, freeze, cleanup, unmount };
}

describe("Freezable", () => {
  it("updates until frozen", () => {
    const { container, setText } = setup();
    setText("b");
    expect(container.textContent).toBe("b");
  });

  it("keeps its DOM as it was once frozen", () => {
    const { container, setText, freeze } = setup();
    freeze();
    setText("b");
    expect(container.textContent).toBe("a");
    expect(container.querySelector("div")?.inert).toBe(true);
  });

  it("skips updates from the change that freezes it", () => {
    const { container, setText, freeze } = setup();
    batch(() => {
      freeze();
      setText("b");
    });
    expect(container.textContent).toBe("a");
  });

  it("disposes its children once, frozen or unmounted", () => {
    const { freeze, cleanup, unmount } = setup();
    freeze();
    expect(cleanup).toHaveBeenCalledTimes(1);
    unmount();
    expect(cleanup).toHaveBeenCalledTimes(1);
  });
});
