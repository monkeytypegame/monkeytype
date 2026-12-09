import "../../../__harness__/mock-static";
import { render } from "@solidjs/testing-library";
import { createSignal } from "solid-js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type {
  CaretTarget,
  WordsCaret,
  WordsTest,
} from "../../../../src/ts/components/pages/test/words-test";

import { Caret } from "../../../../src/ts/components/pages/test/caret";
import { localWordsTest } from "../../../../src/ts/components/pages/test/local-words";
import { Words } from "../../../../src/ts/components/pages/test/Words";
import {
  createWordsRender,
  wordsRenderState,
} from "../../../../src/ts/states/words-render";

/** A test shown on its own store, like a spectated one. */
function spectatedTest(): WordsTest {
  const render = createWordsRender();
  return {
    ...localWordsTest,
    render,
    activeWordIndex: () => 0,
    isZen: () => false,
    getWord: (index) => {
      const word = render.state.words[index];
      return word && { display: word.text };
    },
  };
}

function playerCaret(
  name: string,
  color: string,
): { caret: WordsCaret; setTarget: (target: CaretTarget) => void } {
  const [target, setTarget] = createSignal<CaretTarget>();
  const caret: WordsCaret = {
    element: "tribeCaret",
    style: () => "default",
    target,
    color: () => color,
    label: () => name,
  };
  return { caret, setTarget };
}

function caretEls(container: HTMLElement): HTMLElement[] {
  return [
    ...container.querySelectorAll<HTMLElement>(
      '[data-ui-element="tribeCaret"]',
    ),
  ];
}

beforeEach(() => {
  vi.stubGlobal("requestAnimationFrame", () => 0);
  vi.stubGlobal("cancelAnimationFrame", () => undefined);
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("Words carets", () => {
  it("renders no main caret without a typist", () => {
    const { container } = render(() => <Words test={spectatedTest()} />);

    expect(container.querySelector('[data-ui-element="caret"]')).toBeNull();
    expect(container.querySelector('[data-ui-element="words"]')).not.toBeNull();
  });

  it("renders a caret per entry, with its color and label", () => {
    const alice = playerCaret("alice", "rgb(255, 0, 0)");
    const bob = playerCaret("bob", "rgb(0, 0, 255)");

    const { container } = render(() => (
      <Words test={spectatedTest()} carets={[alice.caret, bob.caret]} />
    ));

    const els = caretEls(container);
    expect(els.map((el) => el.textContent)).toEqual(["alice", "bob"]);
    expect(els.map((el) => el.style.backgroundColor)).toEqual([
      "rgb(255, 0, 0)",
      "rgb(0, 0, 255)",
    ]);
  });

  it("shows a caret once it has a target and moves it there", () => {
    const goTo = vi.spyOn(Caret.prototype, "goTo");
    const test = spectatedTest();
    const alice = playerCaret("alice", "red");
    const bob = playerCaret("bob", "blue");
    const { container } = render(() => (
      <Words test={test} carets={[alice.caret, bob.caret]} />
    ));
    test.render.replaceWords([{ display: "hello" }, { display: "world" }], {
      activeWordIndex: 0,
    });
    goTo.mockClear();

    expect(
      caretEls(container).map((el) => el.classList.contains("hidden")),
    ).toEqual([true, true]);

    alice.setTarget({ wordIndex: 1, letterIndex: 2, stepEnd: 0 });

    expect(
      caretEls(container).map((el) => el.classList.contains("hidden")),
    ).toEqual([false, true]);
    expect(goTo).toHaveBeenCalledTimes(1);
    expect(goTo.mock.calls[0]?.[0]).toMatchObject({
      wordIndex: 1,
      letterIndex: 2,
    });
  });

  it("drops a caret removed from the list", () => {
    const alice = playerCaret("alice", "red");
    const bob = playerCaret("bob", "blue");
    const [carets, setCarets] = createSignal([alice.caret, bob.caret]);
    const { container } = render(() => (
      <Words test={spectatedTest()} carets={carets()} />
    ));

    setCarets([bob.caret]);

    expect(caretEls(container).map((el) => el.textContent)).toEqual(["bob"]);
  });

  it("renders its own store, not the local test's", () => {
    const test = spectatedTest();
    const { container } = render(() => <Words test={test} />);

    test.render.replaceWords([{ display: "a" }, { display: "b" }], {
      activeWordIndex: 0,
    });

    expect(container.querySelectorAll(".word")).toHaveLength(2);
    expect(wordsRenderState.words).toHaveLength(0);
  });
});
