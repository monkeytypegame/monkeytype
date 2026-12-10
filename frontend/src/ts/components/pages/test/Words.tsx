import { CaretStyle } from "@monkeytype/schemas/configs";
import { clsx } from "clsx";
import {
  createMemo,
  createSelector,
  createSignal,
  For,
  JSXElement,
  onCleanup,
  onMount,
  Show,
} from "solid-js";

import { getConfig } from "../../../config/store";
import {
  isErrorBorderDisabled,
  isJoiningScript,
  isLanguageRightToLeft,
  isReadAheadDisabled,
  isWordsHidden,
} from "../../../states/test";
import {
  getTribeCarets,
  isPracticeShown,
  type TribeCaret,
} from "../../../states/tribe";
import { paceCaretTarget } from "../../../test/engine/pace-caret";
import { cn } from "../../../utils/cn";
import { isCaretDebug } from "./caret";
import { Word } from "./Word";
import { createWordRegistry, type WordRegistry } from "./word-registry";
import { createWordsLayout, type WordsLayoutProps } from "./words-layout";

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

export type WordsProps = WordsLayoutProps & {
  /** rendered inside the wrapper, before the words (eg. the words input) */
  children?: JSXElement;
  /** hides the words and their wrapper (eg. memory funbox) */
  hidden?: boolean;
  onClick?: () => void;
  /** renders the pace caret */
  paceCaret?: boolean;
  /** blurred (out of focus warning) */
  blurred?: boolean;
  /** the typist is typing: the caret doesn't blink */
  focusMode?: boolean;
};

/**
 * Renders the words of its render source and the carets on them in their
 * wrapper, which clips them, and lays them out. The only thing that moves the
 * carets. Follows the player whose progress the render holds: its caret is
 * the main caret, its active word drives line jumps and tape scroll. The test
 * page's Words is the one with the #wordsWrapper, #words, #caret and
 * #paceCaret ids (custom CSS).
 */
export function Words(props: WordsProps): JSXElement {
  let wordsWrapperRef: HTMLDivElement | undefined;
  let wordsRef: HTMLDivElement | undefined;
  let caretRef: HTMLDivElement | undefined;
  let paceCaretRef: HTMLDivElement | undefined;
  const [tribeCaretRefs, setTribeCaretRefs] = createSignal<
    ReadonlyMap<string, HTMLElement>
  >(new Map());
  const registerTribeCaret = (userId: string, el: HTMLElement): void => {
    setTribeCaretRefs((refs) => new Map(refs).set(userId, el));
    onCleanup(() =>
      setTribeCaretRefs((refs) => {
        if (refs.get(userId) !== el) return refs;
        const next = new Map(refs);
        next.delete(userId);
        return next;
      }),
    );
  };
  const registry = createWordRegistry();
  // reads its elements lazily, they mount after it
  const layout = createWordsLayout(props, {
    registry,
    words: () => wordsRef,
    wordsWrapper: () => wordsWrapperRef,
    caret: () => caretRef,
    paceCaret: () => paceCaretRef,
    tribeCarets: tribeCaretRefs,
  });
  // by id: an error update keeps the element (and its position). None on a
  // matchmaking practice: they come with the race's test
  const tribeCaretIds = createMemo(
    () =>
      getConfig.tribeCarets === "off" || isPracticeShown()
        ? []
        : getTribeCarets().map((caret) => caret.id),
    undefined,
    { equals: (a, b) => a.join() === b.join() },
  );
  // oxlint-disable-next-line solid/reactivity -- a Words follows one render for its lifetime, like its layout
  const state = props.render.state;
  const id = (name: string): string | undefined =>
    props.isTestPage === true ? name : undefined;

  const isActive = createSelector(() => state.renderedActiveWordIndex);
  // words that render anything: the word, or only its line break (tape
  // hidden words ending a line keep it, so the lines don't collapse)
  const wordItems = createMemo(() =>
    state.words
      .slice(layout.firstMountedIndex())
      .filter((word) => layout.isWordRendered(word.index) || word.endsLine),
  );
  // measured unblurred
  const isBlurred = (): boolean =>
    props.blurred === true && !layout.isMeasuring();

  return (
    <div
      id={id("wordsWrapper")}
      data-ui-element="wordsWrapper"
      ref={(el) => (wordsWrapperRef = el)}
      class={cn("content-grid full-width", wordsModeClasses(), {
        hidden: props.hidden === true,
      })}
      translate="no"
      onClick={() => props.onClick?.()}
    >
      {props.children}
      <Show when={props.paceCaret}>
        <Caret
          id={id("paceCaret")}
          element="paceCaret"
          ref={(el) => (paceCaretRef = el)}
          caretStyle={getConfig.paceCaretStyle}
          hidden={paceCaretTarget() === undefined}
          debug={isCaretDebug()}
        />
      </Show>
      <For each={tribeCaretIds()}>
        {(userId) => (
          <TribeCaretElement
            caret={getTribeCarets().find((caret) => caret.id === userId)}
            register={(el) => registerTribeCaret(userId, el)}
          />
        )}
      </For>
      <Caret
        id={id("caret")}
        element="caret"
        ref={(el) => (caretRef = el)}
        caretStyle={getConfig.caretStyle}
        hidden={!layout.isCaretShown()}
        // it stops blinking while typing
        blink={
          props.focusMode === true
            ? "none"
            : getConfig.smoothCaret === "off"
              ? "caretFlashHard"
              : "caretFlashSmooth"
        }
      />
      <div
        id={id("words")}
        ref={(el) => (wordsRef = el)}
        data-ui-element="words"
        data-ui-word-highlight={getConfig.highlightMode.replaceAll("_", "-")}
        data-ui-blind={getConfig.blindMode ? "" : undefined}
        data-ui-flipped={getConfig.flipTestColors ? "" : undefined}
        data-ui-colorful={getConfig.colorfulMode ? "" : undefined}
        data-ui-joining-script={isJoiningScript() ? "" : undefined}
        data-ui-rtl={isLanguageRightToLeft() ? "" : undefined}
        class={cn("full-width", {
          ...wordsModeClasses(),
          flipped: getConfig.flipTestColors,
          colorfulMode: getConfig.colorfulMode,
          rightToLeftTest: isLanguageRightToLeft(),
          ...prefixedClass("highlight", getConfig.highlightMode),
          ...prefixedClass("typed-effect", getConfig.typedEffect),
          blurred: isBlurred(),
          hidden: isWordsHidden(),
          read_ahead_disabled: isReadAheadDisabled(),
          noErrorBorder: isErrorBorderDisabled(),
          joiningScript: isJoiningScript(),
        })}
        // only what .blurred changes: font size and margins must apply at once,
        // the layout measures them right away
        style={{
          transition: isBlurred() ? "opacity 0.25s, filter 0.25s" : "none",
        }}
      >
        <For each={wordItems()}>
          {(word) => (
            <>
              <Show when={layout.isWordRendered(word.index)}>
                <Word
                  word={word}
                  isActive={isActive}
                  register={registry.registerWord}
                  rendersLettersFromInput={state.rendersLettersFromInput}
                  trackTypoHintsLayout={layout.trackTypoHintsLayout}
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

/**
 * A caret element (caret, pace caret). Words' layout moves it through its
 * ref; this renders its style class, visibility and blinking.
 */
function Caret(props: {
  /** the test page's: #caret, #paceCaret */
  id: string | undefined;
  element: "caret" | "paceCaret";
  ref: (el: HTMLDivElement) => void;
  caretStyle: CaretStyle;
  hidden: boolean;
  /** outlined, dev options' caret debug */
  debug?: boolean;
  /** its blink animation, the stylesheet's when undefined */
  blink?: "none" | "caretFlashHard" | "caretFlashSmooth";
}): JSXElement {
  return (
    <div
      id={props.id}
      ref={props.ref}
      data-ui-element={props.element}
      data-ui-variant={props.caretStyle}
      // the style class stays for legacy theme selectors (#caret.banana)
      // not cn: tailwind-merge drops a style class like block next to hidden
      class={clsx("full-width", props.caretStyle, {
        hidden: props.hidden,
        debug: props.debug,
      })}
      style={{
        "font-size": `${getConfig.fontSize}rem`,
        "animation-name": props.blink,
      }}
    ></div>
  );
}

/**
 * Another tribe player's caret, with their name. Words' layout moves it
 * through its ref, to the player's progress.
 */
function TribeCaretElement(props: {
  caret: TribeCaret | undefined;
  register: (el: HTMLElement) => void;
}): JSXElement {
  let ref: HTMLDivElement | undefined;
  onMount(() => {
    if (ref !== undefined) props.register(ref);
  });

  return (
    <div
      ref={(el) => (ref = el)}
      data-ui-element="tribeCaret"
      data-ui-variant="default"
      data-ui-error={props.caret?.error === true ? "" : undefined}
      class="full-width"
      style={{ "font-size": `${getConfig.fontSize}rem` }}
    >
      <div
        class={cn("caretName", {
          hidden: getConfig.tribeCarets === "noNames",
        })}
      >
        {props.caret?.name}
      </div>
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
