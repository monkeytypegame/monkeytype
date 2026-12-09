import { CaretStyle } from "@monkeytype/schemas/configs";
import { clsx } from "clsx";
import {
  createMemo,
  createSelector,
  For,
  JSXElement,
  onCleanup,
  onMount,
  Show,
} from "solid-js";

import type { WordsCaret, WordsTest, WordsTypist } from "./words-test";

import { getConfig } from "../../../config/store";
// display state, like the config: the viewer's custom background
import { isErrorBorderDisabled } from "../../../states/test";
import { cn } from "../../../utils/cn";
import { isCaretDebug } from "./caret";
import { Word } from "./Word";
import { createWordRegistry, type WordRegistry } from "./word-registry";
import { createWordsLayout } from "./words-layout";

function prefixedClass(
  prefix: string,
  value: string | null,
): Record<string, boolean> {
  if (value === null) return {};
  return { [`${prefix}-${value.replaceAll("_", "-")}`]: true };
}

/** Classes shared by the words and their wrapper. */
function wordsModeClasses(): Record<string, boolean> {
  return {
    tape: getConfig.tapeMode !== "off",
    blind: getConfig.blindMode,
    indicateTyposBelow:
      getConfig.indicateTypos === "below" || getConfig.indicateTypos === "both",
    hideExtraLetters: getConfig.hideExtraLetters,
  };
}

/**
 * Renders a test's words in their wrapper, with the carets on them, and lays
 * them out. The only thing that moves the carets. Takes everything it shows
 * through its props, display config aside: several can show different tests
 * on one page.
 */
export function Words(props: {
  /** the test it shows */
  test: WordsTest;
  /** the local typist, if the test is typed here */
  typist?: WordsTypist;
  /** rendered in the wrapper before the words: the typist's input */
  children?: JSXElement;
  /** carets besides the typist's: the pace caret, other players' */
  carets?: WordsCaret[];
  /**
   * sets the ids (wordsWrapper, words, caret, paceCaret) for custom CSS that
   * still selects by them. One instance per page: the test page's
   */
  withIds?: boolean;
}): JSXElement {
  // fixed per instance: the layout and the store are bound to them
  // oxlint-disable-next-line solid/reactivity
  const { test, typist } = props;
  const { render } = test;
  let wrapperRef: HTMLDivElement | undefined;
  let wordsRef: HTMLDivElement | undefined;
  let caretRef: HTMLDivElement | undefined;
  const registry = createWordRegistry();
  // reads its elements lazily, they mount after it
  const layout = createWordsLayout({
    registry,
    test,
    typist,
    words: () => wordsRef,
    wordsWrapper: () => wrapperRef,
    caret: () => caretRef,
  });

  const isActive = createSelector(() => render.state.renderedActiveWordIndex);
  // words that render anything: the word, or only its line break (tape
  // hidden words ending a line keep it, so the lines don't collapse)
  const wordItems = createMemo(() =>
    render.state.words
      .slice(render.firstMountedIndex())
      .filter((word) => render.isWordRendered(word.index) || word.endsLine),
  );
  const isOutOfFocus = (): boolean => typist?.isOutOfFocus() ?? false;
  const id = (name: string): string | undefined =>
    props.withIds === true ? name : undefined;

  return (
    <div
      id={id("wordsWrapper")}
      data-ui-element="wordsWrapper"
      ref={(el) => (wrapperRef = el)}
      class={cn("content-grid full-width", wordsModeClasses(), {
        hidden: test.isWrapperHidden(),
      })}
      translate="no"
      onClick={() => typist?.onWrapperClick()}
    >
      {props.children}
      <For each={props.carets ?? []}>
        {(caret) => (
          <OtherCaret
            caret={caret}
            withId={props.withIds === true}
            register={layout.registerCaret}
          />
        )}
      </For>
      <Show when={typist}>
        {(typist) => (
          <Caret
            element="caret"
            id={id("caret")}
            ref={(el) => (caretRef = el)}
            caretStyle={getConfig.caretStyle}
            hidden={!layout.isCaretShown()}
            // it stops blinking while typing
            blink={
              typist().isFocusMode()
                ? "none"
                : getConfig.smoothCaret === "off"
                  ? "caretFlashHard"
                  : "caretFlashSmooth"
            }
          />
        )}
      </Show>
      <div
        id={id("words")}
        ref={(el) => (wordsRef = el)}
        data-ui-element="words"
        data-ui-word-highlight={getConfig.highlightMode.replaceAll("_", "-")}
        data-ui-blind={getConfig.blindMode ? "" : undefined}
        data-ui-flipped={getConfig.flipTestColors ? "" : undefined}
        data-ui-colorful={getConfig.colorfulMode ? "" : undefined}
        data-ui-joining-script={test.isJoiningScript() ? "" : undefined}
        data-ui-rtl={test.isLanguageRightToLeft() ? "" : undefined}
        class={cn("full-width", {
          ...wordsModeClasses(),
          flipped: getConfig.flipTestColors,
          colorfulMode: getConfig.colorfulMode,
          rightToLeftTest: test.isLanguageRightToLeft(),
          ...prefixedClass("highlight", getConfig.highlightMode),
          ...prefixedClass("typed-effect", getConfig.typedEffect),
          blurred: isOutOfFocus(),
          hidden: test.isWordsHidden(),
          read_ahead_disabled: test.isReadAheadDisabled(),
          noErrorBorder: isErrorBorderDisabled(),
          joiningScript: test.isJoiningScript(),
        })}
        // only what .blurred changes: font size and margins must apply at once,
        // the layout measures them right away
        style={{
          transition: isOutOfFocus() ? "opacity 0.25s, filter 0.25s" : "none",
        }}
      >
        <For each={wordItems()}>
          {(word) => (
            <>
              <Show when={render.isWordRendered(word.index)}>
                <Word
                  word={word}
                  render={render}
                  isActive={isActive}
                  register={registry.registerWord}
                />
              </Show>
              <Show when={word.endsLine}>
                <LineBreak
                  index={word.index}
                  register={registry.registerLineBreak}
                />
              </Show>
            </>
          )}
        </For>
      </div>
    </div>
  );
}

/** A caret besides the typist's, registered with the layout once mounted. */
function OtherCaret(props: {
  caret: WordsCaret;
  withId: boolean;
  register: (caret: WordsCaret, el: HTMLElement) => void;
}): JSXElement {
  let ref: HTMLDivElement | undefined;
  onMount(() => {
    if (ref !== undefined) props.register(props.caret, ref);
  });
  return (
    <Caret
      element={props.caret.element}
      id={props.withId ? props.caret.id : undefined}
      ref={(el) => (ref = el)}
      caretStyle={props.caret.style()}
      hidden={props.caret.target() === undefined}
      debug={props.caret.debug === true && isCaretDebug()}
      color={props.caret.color?.()}
      label={props.caret.label?.()}
    />
  );
}

/**
 * A caret element (caret, paceCaret, ...). Words' layout moves it through its
 * ref; this renders its style class, visibility, blinking, color and label.
 */
function Caret(props: {
  element: string;
  id: string | undefined;
  ref: (el: HTMLDivElement) => void;
  caretStyle: CaretStyle;
  hidden: boolean;
  /** outlined, dev options' caret debug */
  debug?: boolean;
  /** its blink animation, the stylesheet's when undefined */
  blink?: "none" | "caretFlashHard" | "caretFlashSmooth";
  /** its background, the stylesheet's when undefined */
  color?: string;
  /** shown under it */
  label?: string;
}): JSXElement {
  return (
    <div
      ref={props.ref}
      id={props.id}
      data-ui-element={props.element}
      data-ui-variant={props.caretStyle}
      // the style class stays for legacy theme selectors (.banana)
      // not cn: tailwind-merge drops a style class like block next to hidden
      class={clsx("full-width", props.caretStyle, {
        hidden: props.hidden,
        debug: props.debug,
      })}
      style={{
        "font-size": `${getConfig.fontSize}rem`,
        "animation-name": props.blink,
        "background-color": props.color,
      }}
    >
      <Show when={props.label}>
        <div data-ui-element="caretLabel">{props.label}</div>
      </Show>
    </div>
  );
}

/** The line break after word `index`, registered for the layout. */
function LineBreak(props: {
  index: number;
  register: WordRegistry["registerLineBreak"];
}): JSXElement {
  let beforeRef: HTMLDivElement | undefined;
  let afterRef: HTMLDivElement | undefined;

  onMount(() => {
    if (beforeRef === undefined || afterRef === undefined) return;
    const index = props.index;
    onCleanup(props.register(index, { before: beforeRef, after: afterRef }));
  });

  return (
    <>
      <div ref={(el) => (beforeRef = el)} class="beforeNewline"></div>
      <div class="newline"></div>
      <div ref={(el) => (afterRef = el)} class="afterNewline"></div>
    </>
  );
}
