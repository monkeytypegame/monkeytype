import type { JSAnimation } from "animejs";

import {
  Accessor,
  batch,
  createEffect,
  createSignal,
  on,
  onCleanup,
  onMount,
  untrack,
} from "solid-js";
import { createStore } from "solid-js/store";
import { debounce, throttle } from "throttle-debounce";

import { getConfig } from "../../../config/store";
import { createTrigger } from "../../../hooks/createTrigger";
import { getFontPreview } from "../../../states/font";
import { getTestDirection, isTestRightToLeft } from "../../../states/test";
import {
  registerTestWordRenderedCheck,
  type WordsFlush,
  type WordsRender,
} from "../../../states/words-render";
import { getActiveWordIndex } from "../../../test/engine/state";
import {
  type PaceCaretTarget,
  paceCaretTarget,
} from "../../../test/engine/pace-caret";
import { getTribeCaretPosition } from "../../../tribe/tribe-positions";
import { ElementWithUtils } from "../../../utils/dom";
import * as Strings from "../../../utils/strings";
import { Caret, getTapeLetterShift } from "./caret";
import type { MountedWord, WordRegistry } from "./word-registry";

type WordChange = "forward" | "back" | "initial";

/** A rendered word or line break, in #words' order. */
type LayoutItem =
  | { kind: "word"; index: number; el: ElementWithUtils }
  | {
      kind: "lineBreak";
      /** of the word ending the line */
      index: number;
      before: ElementWithUtils;
      after: ElementWithUtils;
    };

type LineBreakItem = Extract<LayoutItem, { kind: "lineBreak" }>;

function isLineBreak(item: LayoutItem): item is LineBreakItem {
  return item.kind === "lineBreak";
}

/** What the layout needs from its Words, besides the elements. */
export type WordsLayoutProps = {
  render: WordsRender;
  /**
   * the local test's Words: the input path's checks (overflow guard, previous
   * word rendered) read it. Read once
   */
  isTestPage?: boolean;
  /** the caret is shown (eg. the words input is focused). Default true */
  focused?: boolean;
  /** the test is over: the layout stops, the caret hides */
  finished?: boolean;
  /** timed test: always one line at a time, even with show all lines */
  timed?: boolean;
  /** custom text: the wrapper is sized again on every line jump */
  resizeWrapperOnLineJump?: boolean;
  /**
   * typing can't wrap the active word (the input blocks extra letters that
   * would): input doesn't check for wrapped words
   */
  overflowGuarded?: boolean;
  /**
   * The active word got its final position (after line jump, tape scroll,
   * layout from scratch) or the window was resized. `word` undefined: not
   * rendered.
   */
  onActiveWordLayout?: (layout: {
    word: HTMLElement | undefined;
    wordsWrapper: HTMLElement;
    reason: "layout" | "resize";
  }) => void;
  /** Where the main caret is heading, in page coordinates. */
  onMainCaretMove?: (position: { x: number; y: number }) => void;
  /** The height of a line, measured when the wrapper is sized. */
  onLineHeight?: (height: number) => void;
  /** The wrapper is about to be measured and sized: it must be shown. */
  onBeforeWrapperSize?: () => void;
};

type ShownWordsWriter = ReturnType<typeof createShownWords>;

/** The test page's mounted Words, for the overflow check. */
let testPageMount:
  | {
      registry: WordRegistry;
      render: WordsRender;
      shown: ShownWordsWriter;
      invalidateTypoHintsLayout: () => void;
    }
  | undefined;

export const __testing = {
  /** The test page's Words' shown words, to hide words as layout would. */
  getTestPageShownWords: (): ShownWordsWriter | undefined =>
    testPageMount?.shown,
  /** Makes the test page's Words' typo hints re-measure, as layout would. */
  invalidateTestPageTypoHintsLayout: (): void =>
    testPageMount?.invalidateTypoHintsLayout(),
};

/**
 * Typed input of word `index` as rendered (the last flush), with its IME
 * composition. The caret and the tape follow what's on screen, minus a letter
 * blocked by stop on letter.
 */
function getRenderedInput(
  render: WordsRender,
  index: number,
): {
  input: string;
  composition: string;
} {
  const word = render.state.words[index];
  if (word === undefined) return { input: "", composition: "" };
  return {
    input: word.input.slice(0, word.acceptedLength),
    composition: word.composition,
  };
}

/**
 * The rendered words and line breaks in #words' order, as of the last
 * flush. Words hidden by tape scroll keep only their line break.
 */
function getLayoutItemsOf(
  registry: WordRegistry,
  render: WordsRender,
  shown: ShownWords,
): LayoutItem[] {
  const items: LayoutItem[] = [];
  const renderedWords = render.state.words;
  for (let i = shown.firstMountedIndex(); i < renderedWords.length; i++) {
    if (shown.isWordRendered(i)) {
      const word = registry.getWord(i);
      if (word !== undefined) {
        items.push({
          kind: "word",
          index: i,
          el: new ElementWithUtils(word.el),
        });
      }
    }
    if (renderedWords[i]?.endsLine !== true) continue;
    const lineBreak = registry.getLineBreak(i);
    if (lineBreak === undefined) continue;
    items.push({
      kind: "lineBreak",
      index: i,
      before: new ElementWithUtils(lineBreak.before),
      after: new ElementWithUtils(lineBreak.after),
    });
  }
  return items;
}

function getActiveItemIndex(
  items: LayoutItem[],
  activeWordIndex: number,
): number {
  return items.findIndex(
    (item) => item.kind === "word" && item.index === activeWordIndex,
  );
}

/**
 * Top of the closest line above word `wordIndex`, undefined if it's on the
 * first rendered line.
 */
function getLineAboveTop(
  registry: WordRegistry,
  shown: ShownWords,
  wordIndex: number,
  wordTop: number,
): number | undefined {
  for (let i = wordIndex - 1; i >= shown.firstRenderedWordIndex(); i--) {
    const top = registry.getWord(i)?.el.offsetTop;
    if (top !== undefined && top < wordTop) return top;
  }
  return undefined;
}

// this is needed in tape mode because sometimes we want the newline character to appear above the next line
// and sometimes we want it to be shifted to the left
// (for example if the newline is typed incorrectly, or there are any extra letters after it)
function getNlCharWidth(
  registry: WordRegistry,
  render: WordsRender,
  /** undefined: its line's words are removed */
  lastWordInLineIndex: number | undefined,
): number {
  if (lastWordInLineIndex === undefined) return 0;
  const word = render.state.words[lastWordInLineIndex];
  if (word === undefined) return 0;
  // the line break's own letter, not a typed newline (extra or typo) after it
  const chars = Strings.splitIntoCharacters(
    render.state.rendersLettersFromInput ? word.input : word.text,
  );
  if (chars[chars.length - 1] !== "\n") return 0;
  const nlChar = registry
    .getWord(lastWordInLineIndex)
    ?.getLetter(chars.length - 1);
  const nlStatus = nlChar?.getAttribute("data-ui-state");
  if (
    nlChar === undefined ||
    nlStatus === "incorrect" ||
    nlStatus === "extra"
  ) {
    return 0;
  }
  const letterComputedStyle = window.getComputedStyle(nlChar);
  const letterMargin =
    parseFloat(letterComputedStyle.marginLeft) +
    parseFloat(letterComputedStyle.marginRight);
  return nlChar.offsetWidth + letterMargin;
}

function getMarginLeft(el: ElementWithUtils): number {
  return parseFloat(el.getStyle().marginLeft) || 0;
}

const tapeScrollEase = "inOut(1.25)";

/** Sets `el`'s left margin, animated when smooth line scroll is on. */
function setMarginLeft(
  el: ElementWithUtils,
  marginLeft: number,
  duration: number,
): void {
  if (getConfig.smoothLineScroll) {
    el.animate({ marginLeft, duration, ease: tapeScrollEase });
  } else {
    el.setStyle({ marginLeft: `${marginLeft}px` });
  }
}

function getTopAndHeightWithDifferentData(
  activeWord: MountedWord,
  data: string,
): {
  top: number;
  height: number;
} {
  const domLettersCount = activeWord.getLetterCount();
  const nodes = [];
  for (let i = domLettersCount; i < data.length; i++) {
    const tempLetter = document.createElement("letter");
    tempLetter.dataset["uiElement"] = "letter";
    const displayData = data[i] === " " ? "_" : data[i];
    tempLetter.textContent = displayData as string;
    nodes.push(tempLetter);
  }

  activeWord.getLetter(domLettersCount - 1)?.after(...nodes);

  const top = activeWord.el.offsetTop;
  const height = activeWord.el.offsetHeight;
  for (const node of nodes) {
    node.remove();
  }

  return { top, height };
}

/**
 * Whether appending `data` to the local test's active word would push it onto
 * the next line or wrap its letters. Expensive - causes layout reflows.
 */
export function wouldActiveWordOverflow(
  inputValue: string,
  data: string,
): boolean {
  const activeWordIndex = getActiveWordIndex();
  const activeWord = testPageMount?.registry.getWord(activeWordIndex);
  // Active word not rendered yet (word change and append in the same frame),
  // or no Words mounted. Rendering here would put a reactive render on the
  // input path, so assume the worst: this guard only runs for extra letters,
  // blocking one is cheap, letting it wrap the word is not.
  if (activeWord === undefined) return true;

  // measured now, like the probe below: a line jump may be moving the word.
  // Its rendered letters are a lower bound for its unrendered input, so this
  // can't miss an overflow
  const baseTop = activeWord.el.offsetTop;
  const baseHeight = activeWord.el.offsetHeight;

  // pending (not yet rendered) input has to be accounted for
  const pending = testPageMount?.render.getPendingWordInput(activeWordIndex);
  const { top, height } = getTopAndHeightWithDifferentData(
    activeWord,
    (pending ?? inputValue) + data,
  );
  // word jumped to next line, or letters wrapped to next line
  return top > baseTop || height > baseHeight;
}

/** Which of a Words' words are shown: line jumps and tape scrolls hide some. */
type ShownWords = {
  /** words below this index are not rendered (line jump, tape scroll) */
  firstRenderedWordIndex: () => number;
  /** Whether word `index` is rendered. Reactive. */
  isWordRendered: (index: number) => boolean;
  /**
   * First word with anything mounted: its word, or only its line break
   * (tape). Reactive.
   */
  firstMountedIndex: () => number;
};

/**
 * A Words' shown words, for the words of `render`: line jumps and tape
 * scrolls only ever raise them, replaced words start from the first.
 */
function createShownWords(render: WordsRender): ShownWords & {
  /**
   * Tape scroll: stops rendering words below `index`, keeping their line
   * breaks. Renders synchronously so the caller can measure the updated DOM.
   */
  setFirstRenderedWordIndex: (index: number) => void;
  /**
   * Line jump: stops rendering words below `index` and their line breaks.
   * Renders synchronously like setFirstRenderedWordIndex.
   */
  setFirstRenderedLine: (index: number) => void;
} {
  const [shown, setShown] = createStore({
    // the words these apply to: replaced words show from the first
    generation: render.state.generation,
    firstWordIndex: 0,
    /**
     * line breaks of words below this index are not rendered (line jump).
     * Tape scroll hides words only, their line breaks keep the lines in place
     */
    firstLineBreakIndex: 0,
  });
  const isCurrent = (): boolean => shown.generation === render.state.generation;
  const firstRenderedWordIndex = (): number =>
    isCurrent() ? shown.firstWordIndex : 0;
  const firstRenderedLineBreakIndex = (): number =>
    isCurrent() ? shown.firstLineBreakIndex : 0;
  const raise = (wordIndex: number, lineBreakIndex: number): void => {
    setShown({
      generation: render.state.generation,
      firstWordIndex: Math.max(firstRenderedWordIndex(), wordIndex),
      firstLineBreakIndex: Math.max(
        firstRenderedLineBreakIndex(),
        lineBreakIndex,
      ),
    });
  };
  return {
    firstRenderedWordIndex,
    isWordRendered: (index) => index >= firstRenderedWordIndex(),
    // without line breaks, hidden words mount nothing
    firstMountedIndex: () =>
      render.state.keepsLineBreaks
        ? firstRenderedLineBreakIndex()
        : firstRenderedWordIndex(),
    setFirstRenderedWordIndex: (index) => raise(index, 0),
    setFirstRenderedLine: (index) => batch(() => raise(index, index)),
  };
}

/**
 * Lays out a Words' words (#words): line jump, tape scroll, the words
 * wrapper's height, and moves the caret and pace caret on them. Reacts to
 * its render's flushes, config changes, resizes and the pace caret's target
 * until its owner (the Words component) is disposed.
 */
export function createWordsLayout(
  props: WordsLayoutProps,
  elements: {
    /** the Words' word and line break elements */
    registry: WordRegistry;
    words: () => HTMLElement | undefined;
    wordsWrapper: () => HTMLElement | undefined;
    caret: () => HTMLElement | undefined;
    paceCaret: () => HTMLElement | undefined;
    /** the other tribe players' caret elements, by user id */
    tribeCarets: () => ReadonlyMap<string, HTMLElement>;
  },
): ShownWords & {
  /** focused, test not over, not resizing */
  isCaretShown: Accessor<boolean>;
  /** laying out from scratch: the words are measured unblurred */
  isMeasuring: Accessor<boolean>;
  /** Re-runs the caller whenever typo hints have to re-measure their letters. */
  trackTypoHintsLayout: () => void;
} {
  const { registry } = elements;
  const { render } = props;
  const shown = createShownWords(render);
  const { setFirstRenderedWordIndex, setFirstRenderedLine } = shown;
  const isZen = (): boolean => render.state.rendersLettersFromInput;
  const activeWordIndex = (): number => render.state.renderedActiveWordIndex;

  // letter widths may have changed (font, resize, layout): typo hints
  // re-measure
  const [trackTypoHintsLayout, invalidateTypoHintsLayout] = createTrigger();

  if (props.isTestPage === true) {
    const mount = { registry, render, shown, invalidateTypoHintsLayout };
    testPageMount = mount;
    onCleanup(() => {
      if (testPageMount === mount) testPageMount = undefined;
    });
    onCleanup(registerTestWordRenderedCheck(shown.isWordRendered));
  }
  onCleanup(render.registerRenderedCheck(shown.isWordRendered));

  const [isMeasuring, setMeasuring] = createSignal(false);

  function getWordElement(index: number): ElementWithUtils | null {
    const word = registry.getWord(index);
    return word === undefined ? null : new ElementWithUtils(word.el);
  }

  function getActiveWordElement(): ElementWithUtils | null {
    return getWordElement(activeWordIndex());
  }

  function getLayoutItems(): LayoutItem[] {
    return getLayoutItemsOf(registry, render, shown);
  }

  function wordsEl(): ElementWithUtils {
    const el = elements.words();
    if (el === undefined) throw new Error("#words not mounted");
    return new ElementWithUtils(el);
  }

  function wordsWrapperEl(): ElementWithUtils {
    const el = elements.wordsWrapper();
    if (el === undefined) throw new Error("#wordsWrapper not mounted");
    return new ElementWithUtils(el);
  }

  let caretHandle: Caret | undefined;
  let paceCaretHandle: Caret | undefined;
  /** The caret's handle, undefined before it mounts. */
  function caret(): Caret | undefined {
    const el = elements.caret();
    if (el === undefined) return undefined;
    if (caretHandle?.native !== el) {
      caretHandle = new Caret(el, {
        isMainCaret: true,
        style: () => getConfig.caretStyle,
        wordsWrapper: () => wordsWrapperEl().native,
        wordRegistry: registry,
        getWord: (index) => render.state.words[index],
        isZen,
        onPosition: (position) => props.onMainCaretMove?.(position),
      });
    }
    return caretHandle;
  }
  /** The pace caret's handle, undefined before it mounts. */
  function paceCaret(): Caret | undefined {
    const el = elements.paceCaret();
    if (el === undefined) return undefined;
    if (paceCaretHandle?.native !== el) {
      paceCaretHandle = new Caret(el, {
        isMainCaret: false,
        style: () => getConfig.paceCaretStyle,
        wordsWrapper: () => wordsWrapperEl().native,
        wordRegistry: registry,
        getWord: (index) => render.state.words[index],
        isZen,
      });
    }
    return paceCaretHandle;
  }

  const tribeCaretHandles = new WeakMap<HTMLElement, Caret>();
  /** A tribe caret's handle, undefined before it mounts. */
  function tribeCaret(userId: string): Caret | undefined {
    const el = elements.tribeCarets().get(userId);
    if (el === undefined) return undefined;
    let handle = tribeCaretHandles.get(el);
    if (handle === undefined) {
      handle = new Caret(el, {
        isMainCaret: false,
        style: () => "default",
        wordsWrapper: () => wordsWrapperEl().native,
        wordRegistry: registry,
        getWord: (index) => render.state.words[index],
        isZen,
      });
      tribeCaretHandles.set(el, handle);
    }
    return handle;
  }
  /** where each tribe caret is (heading), so it moves only on a change */
  const tribeCaretAt = new WeakMap<Caret, string>();
  function positionKey(position: {
    wordIndex: number;
    letterIndex: number;
  }): string {
    return `${position.wordIndex},${position.letterIndex}`;
  }
  /**
   * Where a player's caret shows: their position, or, while they type extra
   * letters (theirs aren't rendered here), on through the words after it, as
   * far as the extras reach: the first extra at the next word's start, each
   * one more a letter further, a word's end then the next word's start.
   */
  function tribeCaretSpot(
    userId: string,
  ): { wordIndex: number; letterIndex: number } | undefined {
    const position = getTribeCaretPosition(userId);
    if (position === undefined || isZen()) return position;
    const word = render.state.words[position.wordIndex];
    if (word === undefined) return position;
    let extra = position.letterIndex - Array.from(word.text).length;
    if (extra <= 0) return position;
    let wordIndex = position.wordIndex;
    for (;;) {
      const next = render.state.words[wordIndex + 1];
      // no more words: the last one's end
      if (next === undefined) {
        if (wordIndex === position.wordIndex) return position;
        const last = render.state.words[wordIndex]?.text ?? "";
        return { wordIndex, letterIndex: Array.from(last).length };
      }
      wordIndex++;
      // the first extra lands at the word's start
      extra--;
      const length = Array.from(next.text).length;
      if (extra <= length) return { wordIndex, letterIndex: extra };
      extra -= length;
    }
  }
  function allTribeCarets(): Caret[] {
    return [...elements.tribeCarets().keys()]
      .map(tribeCaret)
      .filter((c) => c !== undefined);
  }

  /**
   * Every mounted caret. Line jumps and tape scrolls move them all, so carets
   * added later (tribe) only need to be listed here.
   */
  function allCarets(): Caret[] {
    return [caret(), paceCaret(), ...allTribeCarets()].filter(
      (c) => c !== undefined,
    );
  }

  /** Moves the caret to the typed position in the rendered active word. */
  function updateCaret(noAnim: boolean): void {
    const wordIndex = activeWordIndex();
    const { input, composition } = getRenderedInput(render, wordIndex);
    const typed = input + composition;
    const testDirection = getTestDirection();
    caret()?.goTo({
      wordIndex,
      letterIndex: typed.length,
      testDirection,
      ...(isZen() && {
        zenWordDirection: Strings.getWordDirection(
          Strings.splitIntoCharacters(typed).at(-1),
          testDirection,
        ),
      }),
      animate: getConfig.smoothCaret !== "off" && !noAnim,
    });
  }

  /** New words: the carets drop their animations and margins. */
  function resetCarets(): void {
    caret()?.stopAllAnimations();
    caret()?.clearMargins();
    // the pace caret goes back to the start, tribe carets to their player's
    // position (a spectator's words are laid out again when the followed
    // player goes back a word)
    const place = (
      handle: Caret | undefined,
      position: { wordIndex: number; letterIndex: number } | undefined,
    ): void => {
      if (handle === undefined) return;
      handle.stopAllAnimations();
      handle.clearMargins();
      // zen words have no letters to go to
      if (isZen()) return;
      handle.goTo({
        ...(position ?? { wordIndex: 0, letterIndex: 0 }),
        testDirection: getTestDirection(),
        animate: false,
      });
    };
    place(paceCaret(), undefined);
    for (const userId of elements.tribeCarets().keys()) {
      const handle = tribeCaret(userId);
      const position = untrack(() => tribeCaretSpot(userId));
      if (handle !== undefined) {
        if (position === undefined) tribeCaretAt.delete(handle);
        else tribeCaretAt.set(handle, positionKey(position));
      }
      place(handle, position);
    }
  }

  /** Reports the active word's final position (or a resize). */
  function reportActiveWordLayout(reason: "layout" | "resize"): void {
    props.onActiveWordLayout?.({
      word: getActiveWordElement()?.native,
      wordsWrapper: wordsWrapperEl().native,
      reason,
    });
  }

  let activeWordTop = 0;
  let wordTopBeforeLineJump = 0;
  let lineTransition = false;

  let currentTestLine = 0;
  let currentLinesJumping = 0;

  // bumped when the words are reset: async layout (line jump animation, tape
  // scroll) started for the previous words must not touch the new ones
  let layoutGeneration = 0;
  let lineJumpAnimation: JSAnimation | undefined;

  let laidOutActiveWordIndex: number | undefined;
  let centeringActiveLine: Promise<void> = Promise.resolve();

  /**
   * Shifts #words' left margin by `marginChange`, and the carets by the
   * `widthRemoved` before them.
   */
  function shiftWords(marginChange: number, widthRemoved = marginChange): void {
    const words = wordsEl();
    words.setStyle({ marginLeft: `${getMarginLeft(words) + marginChange}px` });
    for (const c of allCarets()) c.handleTapeWordsRemoved(widthRemoved);
  }

  function invalidateAsyncLayout(): void {
    layoutGeneration++;
    lineJumpAnimation?.cancel();
    lineJumpAnimation = undefined;
    currentLinesJumping = 0;
    lineTransition = false;
  }

  async function layoutActiveWord(wordChange: WordChange): Promise<void> {
    const generation = layoutGeneration;
    const newActiveWordIndex = activeWordIndex();
    let previousActiveWordTop: number | null = null;
    if (wordChange !== "initial" && laidOutActiveWordIndex !== undefined) {
      // in zen mode, going back removes the previous word, so check for null
      previousActiveWordTop =
        getWordElement(laidOutActiveWordIndex)?.getOffsetTop() ?? null;
    }

    const newActiveWord = getActiveWordElement();
    laidOutActiveWordIndex = newActiveWordIndex;
    if (newActiveWord === null) return;

    activeWordTop = newActiveWord.getOffsetTop();

    if (previousActiveWordTop !== null) {
      if (props.timed === true || !getConfig.showAllLines) {
        if (activeWordTop > previousActiveWordTop) {
          // several word changes in one frame can cross more than one line:
          // jump to the line right above the active word, hiding all lines
          // before it
          const lineAboveTop = getLineAboveTop(
            registry,
            shown,
            newActiveWordIndex,
            activeWordTop,
          );
          const crossedLines =
            lineAboveTop !== undefined && lineAboveTop > previousActiveWordTop;
          await lineJump(
            crossedLines ? lineAboveTop : previousActiveWordTop,
            crossedLines,
          );
          if (generation !== layoutGeneration) return;
        }
      }
    }

    if (wordChange !== "initial" && getConfig.tapeMode !== "off") {
      await scrollTape();
    }

    reportActiveWordLayout("layout");
  }

  async function lineJumpIfWrapped(wordIndex: number): Promise<void> {
    // the overflow guard (before-insert-text) blocks word jumps, unless it's
    // off (zen, slow timer) or this isn't the typist's own screen
    if (props.overflowGuarded === true) return;
    if (getConfig.showAllLines) return;
    const wordAtIndex = getWordElement(wordIndex);
    if (wordAtIndex === null) return;
    const wordTop = wordAtIndex.getOffsetTop();
    if (wordTop <= activeWordTop) return;
    // a line jump is animating: only jump again if it wrapped further
    if (lineTransition) {
      if (wordTop <= wordTopBeforeLineJump) return;
    } else {
      wordTopBeforeLineJump = wordTop;
    }
    await lineJump(activeWordTop);
  }

  async function centerActiveLine(): Promise<void> {
    if (getConfig.showAllLines) return;
    centeringActiveLine = jumpToActiveLine();
    await centeringActiveLine;
  }

  async function jumpToActiveLine(): Promise<void> {
    const activeWordEl = getActiveWordElement();
    if (!activeWordEl) return;
    const lineAboveTop = getLineAboveTop(
      registry,
      shown,
      activeWordIndex(),
      activeWordEl.getOffsetTop(),
    );
    if (lineAboveTop !== undefined) await lineJump(lineAboveTop, true);
  }

  function updateWordsWrapperHeight(force = false): void {
    if (props.finished === true) return;
    if (!force && props.resizeWrapperOnLineJump !== true) return;
    const activeWordEl = getActiveWordElement();
    if (!activeWordEl) return;

    props.onBeforeWrapperSize?.();

    const wordComputedStyle = window.getComputedStyle(activeWordEl.native);
    const wordMargin =
      parseInt(wordComputedStyle.marginTop) +
      parseInt(wordComputedStyle.marginBottom);
    const wordHeight = activeWordEl.getOffsetHeight() + wordMargin;

    const showAllLines = getConfig.showAllLines && props.timed !== true;

    if (showAllLines) {
      //allow the wrapper to grow and shink with the words
      wordsWrapperEl().setStyle({ height: "" });
    } else if (isZen()) {
      //zen mode, showAllLines off
      wordsWrapperEl().setStyle({ height: `${wordHeight * 2}px` });
    } else {
      if (getConfig.tapeMode === "off") {
        //tape off, showAllLines off, non-zen mode
        let lines = 0;
        let lastTop = 0;
        let wordIndex = shown.firstRenderedWordIndex();
        let wrapperHeight = 0;

        while (lines < 3) {
          const word = getWordElement(wordIndex);
          if (word === null) break;
          const top = word.getOffsetTop();
          if (top > lastTop) {
            lines++;
            wrapperHeight += word.getOffsetHeight() + wordMargin;
            lastTop = top;
          }
          wordIndex++;
        }
        if (lines < 3) wrapperHeight = wrapperHeight * (3 / lines);

        //limit to 3 lines
        wordsWrapperEl().setStyle({ height: `${wrapperHeight}px` });
      } else {
        //show 3 lines if tape mode is on and has newlines, otherwise use words height (because of indicate typos: below)
        if (render.state.keepsLineBreaks) {
          wordsWrapperEl().setStyle({ height: `${wordHeight * 3}px` });
        } else {
          const wordsHeight = wordsEl().getOffsetHeight() ?? wordHeight;
          wordsWrapperEl().setStyle({ height: `${wordsHeight}px` });
        }
      }
    }

    props.onLineHeight?.(wordHeight);
  }

  function updateWordsMargin(): void {
    if (getConfig.tapeMode !== "off") {
      wordsEl().setStyle({ marginLeft: "0" });
      void scrollTape(true);
    } else {
      wordsEl().setStyle({ marginLeft: "0", marginTop: "0" });
      for (const lineBreak of getLayoutItems().filter(isLineBreak)) {
        lineBreak.after.setStyle({ marginLeft: "0" });
      }
    }
  }

  async function scrollTape(noAnimation = false): Promise<void> {
    if (props.finished === true) return;

    const generation = layoutGeneration;
    await centeringActiveLine;
    if (generation !== layoutGeneration) return;

    const isRtl = isTestRightToLeft();

    const wordsWrapperWidth = wordsWrapperEl().getOffsetWidth();
    const items = getLayoutItems();
    // index of the active word in items
    const activeItemIndex = getActiveItemIndex(items, activeWordIndex());
    const activeItem = items[activeItemIndex];
    if (activeItem?.kind !== "word") return;
    const activeWordEl = activeItem.el;
    const lineBreaks = items.filter(isLineBreak);

    let wordsWidthBeforeActive = 0;
    let fullLineWidths = 0;
    let widthRemoved = 0;
    // removed width per line, the first line of #words first
    const lineWidthRemoved: number[] = [0];
    const afterNewlinesNewMargins: number[] = [];
    // overflown words are only removed from the start. Their line breaks stay
    // rendered until line jump removes their line
    let removing = true;
    let lastWordToRemove: number | undefined;

    /* get last item to loop over */
    let lastItemIndex: number;
    // this will between 0 and 2
    const newLinesBeforeActiveWord = items
      .slice(0, activeItemIndex)
      .filter(isLineBreak).length;
    // the second line break after active word is visible during line jump
    let lastVisibleLineBreak = lineBreaks[newLinesBeforeActiveWord + 1];
    if (lastVisibleLineBreak) {
      lastItemIndex = items.indexOf(lastVisibleLineBreak);
    } else {
      lastVisibleLineBreak = lineBreaks[newLinesBeforeActiveWord];
      if (lastVisibleLineBreak) {
        lastItemIndex = items.indexOf(lastVisibleLineBreak);
      } else {
        lastItemIndex = activeItemIndex - 1;
      }
    }

    const wordRightMargin = parseFloat(
      window.getComputedStyle(activeWordEl.native).marginRight,
    );

    /*calculate .afterNewline & #words new margins + determine elements to remove*/
    for (let i = 0; i <= lastItemIndex; i++) {
      const item = items[i] as LayoutItem;
      if (item.kind === "word") {
        const child = item.el;
        const wordOuterWidth = child.getOuterWidth();
        const wordLeft = Math.floor(child.getOffsetLeft());
        const wordWidth = Math.floor(child.getOffsetWidth());
        removing &&=
          (!isRtl && wordLeft < 0 - wordWidth) ||
          (isRtl && wordLeft > wordsWrapperWidth);
        if (removing) {
          lastWordToRemove = item.index;
          widthRemoved += wordOuterWidth;
          const line = lineWidthRemoved.length - 1;
          lineWidthRemoved[line] =
            (lineWidthRemoved[line] ?? 0) + wordOuterWidth;
        } else {
          fullLineWidths += wordOuterWidth;
          if (i < activeItemIndex) wordsWidthBeforeActive = fullLineWidths;
        }
      } else {
        // a line of removed words has no newline glyph (getNlCharWidth: 0).
        // Its offset carries to every later line and #words' margin, so the
        // lines stay in place relative to each other
        const lineEnd = items[i - 1];
        const nlCharWidth = getNlCharWidth(
          registry,
          render,
          lineEnd?.kind === "word" ? lineEnd.index : undefined,
        );
        fullLineWidths -= nlCharWidth + wordRightMargin;
        if (i < activeItemIndex) wordsWidthBeforeActive = fullLineWidths;

        /** words that are wider than limit can cause a barely visible bottom line shifting,
         * increase limit if that ever happens, but keep the limit because browsers hate
         * ridiculously wide margins which may cause the words to not be displayed
         */
        const limit = 3 * wordsEl().getOffsetWidth();
        lineWidthRemoved.push(0);
        if (fullLineWidths < limit) {
          afterNewlinesNewMargins.push(fullLineWidths);
        } else {
          afterNewlinesNewMargins.push(limit);
          if (i < lastItemIndex) {
            // for the second line break after active word
            afterNewlinesNewMargins.push(limit);
            lineWidthRemoved.push(0);
          }
          break;
        }
      }
    }

    /* remove overflown elements */
    if (lastWordToRemove !== undefined) {
      setFirstRenderedWordIndex(lastWordToRemove + 1);
      // keep every line in place: the first line starts at #words' margin, the
      // others at #words' margin plus their .afterNewline's margin
      const firstLineWidthRemoved = lineWidthRemoved[0] ?? 0;
      for (let i = 0; i < lineWidthRemoved.length - 1; i++) {
        const afterNewlineEl = lineBreaks[i]?.after;
        if (afterNewlineEl === undefined) break;
        const lineIndentChange =
          (lineWidthRemoved[i + 1] ?? 0) - firstLineWidthRemoved;
        afterNewlineEl.setStyle({
          marginLeft: `${getMarginLeft(afterNewlineEl) + lineIndentChange}px`,
        });
      }
      shiftWords(
        isRtl ? -firstLineWidthRemoved : firstLineWidthRemoved,
        isRtl ? -widthRemoved : widthRemoved,
      );
    }

    /* calculate current word width to add to #words margin */
    let currentWordWidth = 0;
    const inputLength = getRenderedInput(render, activeItem.index).input.length;
    if (getConfig.tapeMode === "letter" && inputLength > 0) {
      const activeWord = registry.getWord(activeItem.index);
      if (activeWord !== undefined) {
        currentWordWidth = getTapeLetterShift(activeWord, inputLength);
      }
    }

    /* change to new #words & .afterNewline margins */
    const tapeMarginPx = wordsWrapperWidth * (getConfig.tapeMargin / 100);
    let newMarginOffset = wordsWidthBeforeActive + currentWordWidth;
    let newMargin = tapeMarginPx - newMarginOffset;
    if (isRtl) {
      newMarginOffset *= -1;
      newMargin = wordRightMargin - newMargin;
    }

    const duration = noAnimation ? 0 : 125;

    const caretScrollOptions = {
      newValue: newMarginOffset * -1,
      duration: getConfig.smoothLineScroll ? duration : 0,
      ease: tapeScrollEase,
    };

    for (const c of allCarets()) c.handleTapeScroll(caretScrollOptions);

    setMarginLeft(wordsEl(), newMargin, duration);
    for (let i = 0; i < afterNewlinesNewMargins.length; i++) {
      const lineBreak = lineBreaks[i];
      if (lineBreak === undefined) continue;
      setMarginLeft(lineBreak.after, afterNewlinesNewMargins[i] ?? 0, duration);
    }
  }

  /**
   * Stops rendering the lines up to the word or line break of
   * `lastRemovedIndex`: everything before the first word after it.
   */
  function removeLines(lastRemovedIndex: number): void {
    const items = getLayoutItems();
    // the removed lines may hold only line breaks (tape removed their words)
    const firstKeptItemIndex = items.findIndex(
      (item) => item.kind === "word" && item.index > lastRemovedIndex,
    );
    const firstKeptWord = items[firstKeptItemIndex];
    if (firstKeptWord === undefined) return;

    // tape mode indents the line after a newline with its `.afterNewline`
    const beforeFirstKept = items[firstKeptItemIndex - 1];
    const indent =
      beforeFirstKept?.kind === "lineBreak"
        ? getMarginLeft(beforeFirstKept.after)
        : 0;

    setFirstRenderedLine(firstKeptWord.index);

    if (indent === 0) return;
    // the indent is gone: shift #words by it instead, keeping the lines in place
    for (const lineBreak of getLayoutItems().filter(isLineBreak)) {
      lineBreak.after.setStyle({
        marginLeft: `${getMarginLeft(lineBreak.after) - indent}px`,
      });
    }
    shiftWords(isTestRightToLeft() ? -indent : indent);
  }

  async function lineJump(currentTop: number, force = false): Promise<void> {
    if (currentTestLine > 0 || force) {
      const activeWordEl = getActiveWordElement();
      if (!activeWordEl) return;
      const lastRemovedIndex = getLastIndexAbove(currentTop);
      if (lastRemovedIndex !== undefined) {
        const jumped = await jumpLines(activeWordEl, lastRemovedIndex);
        if (!jumped) return;
      }
    }
    currentTestLine++;
    updateWordsWrapperHeight();
  }

  /**
   * The word or line break (word index) closest before the active word that
   * is above `top`.
   */
  function getLastIndexAbove(top: number): number | undefined {
    const items = getLayoutItems();
    for (
      let i = getActiveItemIndex(items, activeWordIndex()) - 1;
      i >= 0;
      i--
    ) {
      const item = items[i] as LayoutItem;
      // a line break is measured at .beforeNewline, it's the most reliable
      const el = item.kind === "word" ? item.el : item.before;
      if (Math.floor(el.getOffsetTop()) < top) return item.index;
    }
    return undefined;
  }

  /**
   * Scrolls the lines up to `lastRemovedIndex` out and stops rendering them.
   * False if the words were reset meanwhile.
   */
  async function jumpLines(
    activeWordEl: ElementWithUtils,
    lastRemovedIndex: number,
  ): Promise<boolean> {
    currentLinesJumping++;

    const wordHeight = activeWordEl.getOuterHeight();
    const newMarginTop = -1 * wordHeight * currentLinesJumping;
    const duration = 125;

    const caretLineJumpOptions = {
      newMarginTop,
      duration: getConfig.smoothLineScroll ? duration : 0,
    };
    for (const c of allCarets()) c.handleLineJump(caretLineJumpOptions);

    if (getConfig.smoothLineScroll) {
      lineTransition = true;
      const generation = layoutGeneration;
      await new Promise<void>((resolve) => {
        lineJumpAnimation = wordsEl().animate({
          marginTop: newMarginTop,
          duration,
          onComplete: () => resolve(),
        });
      });
      // words were reset meanwhile, everything measured above is stale
      if (generation !== layoutGeneration) return false;
      lineJumpAnimation = undefined;
      currentLinesJumping = 0;
      activeWordTop = activeWordEl.getOffsetTop();
      removeLines(lastRemovedIndex);
      wordsEl().setStyle({ marginTop: "0" });
      lineTransition = false;
    } else {
      currentLinesJumping = 0;
      removeLines(lastRemovedIndex);
    }
    return true;
  }

  /**
   * New words or a config change: lays everything out from scratch. Measures
   * #words, so it has to run after the config classes are applied.
   */
  function layoutAll(): void {
    // lay out unblurred
    setMeasuring(true);
    try {
      updateWordsWrapperHeight(true);
      void centerActiveLine();
      updateWordsMargin();
      invalidateTypoHintsLayout();
      updateCaret(true);
      reportActiveWordLayout("layout");
    } finally {
      setMeasuring(false);
    }
  }

  /**
   * The words are replaced: drops async layout started for the old ones and
   * their layout state. Measures nothing.
   */
  function dropOldWordsLayout(): void {
    invalidateAsyncLayout();
    wordsEl().setStyle({ marginTop: "0" });
    currentTestLine = 0;
    laidOutActiveWordIndex = undefined;
  }
  // Words unmounts: drops a line jump still animating
  onCleanup(dropOldWordsLayout);

  /** The new words' first flush: lays them out from scratch. */
  function layoutNewWords(): void {
    dropOldWordsLayout();
    resetCarets();
    layoutAll();
    void layoutActiveWord("initial");
  }

  /** The active word moving, and the words whose input changed. */
  function layoutChange(flush: WordsFlush): void {
    if (flush.wordChange !== undefined) {
      void layoutActiveWord(flush.wordChange);
    } else if (flush.updatedWords.length > 0 && getConfig.tapeMode !== "off") {
      // typing moves the tape
      void scrollTape();
    }
    for (const wordIndex of flush.updatedWords) {
      void lineJumpIfWrapped(wordIndex);
    }
    updateCaret(false);
  }

  onCleanup(
    render.onFlushed((flush) =>
      flush.newWords ? layoutNewWords() : layoutChange(flush),
    ),
  );
  // mounted on words already rendered (eg. a spectator's): their flush went
  // by before this layout listened. The words register in their own onMount,
  // after this one: lay out once they all have, and once they're in the
  // document (a page rendered before the router attaches it measures nothing)
  let disposed = false;
  let frame: number | undefined;
  onCleanup(() => {
    disposed = true;
    if (frame !== undefined) cancelAnimationFrame(frame);
  });
  function layoutOnceConnected(): void {
    if (disposed) return;
    if (elements.words()?.isConnected !== true) {
      frame = requestAnimationFrame(layoutOnceConnected);
      return;
    }
    frame = undefined;
    layoutNewWords();
  }
  onMount(() => {
    if (render.state.words.length === 0) return;
    queueMicrotask(layoutOnceConnected);
  });

  // effects run after the bindings, so the new config classes are applied
  createEffect(
    on(
      () => [
        getConfig.highlightMode,
        getConfig.typedEffect,
        getConfig.blindMode,
        getConfig.indicateTypos,
        getConfig.tapeMode,
        getConfig.hideExtraLetters,
        getConfig.flipTestColors,
        getConfig.colorfulMode,
        getConfig.showAllLines,
        getConfig.fontSize,
        getConfig.maxLineWidth,
        getConfig.tapeMargin,
      ],
      layoutAll,
      { defer: true },
    ),
  );
  createEffect(
    on(
      () => [getConfig.fontFamily, getConfig.fontSize, getFontPreview()],
      () => {
        if (props.finished === true) return;
        invalidateTypoHintsLayout();
        // letter widths changed once the new font is applied (next frame) and
        // loaded (async)
        const generation = layoutGeneration;
        requestAnimationFrame(() => {
          void document.fonts.ready.then(() => {
            // words reset (restart, unmount) or the test ended meanwhile
            if (generation !== layoutGeneration || props.finished === true) {
              return;
            }
            updateCaret(true);
          });
        });
      },
      { defer: true },
    ),
  );

  const resized = debounce(250, async () => {
    // cleared on every exit: a leftover flag hides the next test's caret
    try {
      if (props.finished === true) return;
      const generation = layoutGeneration;
      if (getConfig.tapeMode !== "off") {
        await scrollTape();
      } else {
        const centering = centerActiveLine();
        invalidateTypoHintsLayout();
        await centering;
      }
      if (generation !== layoutGeneration) return;
      reportActiveWordLayout("resize");
    } finally {
      setResizing(false);
    }
  });
  // the caret is hidden while resizing, shown once the words are laid out
  const [isResizing, setResizing] = createSignal(false);
  const hideCaret = throttle(250, () => setResizing(true));
  function onResize(): void {
    hideCaret();
    resized();
  }
  window.addEventListener("resize", onResize);
  onCleanup(() => {
    window.removeEventListener("resize", onResize);
    hideCaret.cancel();
    resized.cancel();
  });

  // while the input is focused, until the test ends. Hidden while resizing,
  // shown once the words are laid out
  const isCaretShown = (): boolean =>
    props.focused !== false && props.finished !== true && !isResizing();
  // shown again: it may have moved meanwhile
  createEffect(
    on(
      isCaretShown,
      (shown) => {
        if (shown) updateCaret(true);
      },
      { defer: true },
    ),
  );
  // effects run after the bindings: the new style class is applied
  createEffect(
    on(
      () => getConfig.caretStyle,
      () => {
        caret()?.resetWidth();
        updateCaret(true);
      },
      { defer: true },
    ),
  );
  createEffect(
    on(
      () => getConfig.paceCaretStyle,
      () => paceCaret()?.resetWidth(),
      { defer: true },
    ),
  );
  /**
   * Moves a caret at a linear pace, reaching the target by its step end, or
   * snaps it there when not smooth. A step already due (a late frame) snaps
   * too.
   */
  function stepTo(handle: Caret | undefined, target: PaceCaretTarget): void {
    const duration = Math.max(0, target.stepEnd - performance.now());
    try {
      handle?.goTo({
        wordIndex: target.wordIndex,
        letterIndex: target.letterIndex,
        testDirection: getTestDirection(),
        animate: true,
        animationOptions: { duration, easing: "linear" },
      });
    } catch (e) {
      console.error(e);
    }
  }

  createEffect(
    on(
      paceCaretTarget,
      (target) => {
        if (target === undefined) return;
        stepTo(paceCaret(), target);
      },
      { defer: true },
    ),
  );

  // tribe carets glide to their player's newest position, smooth like the
  // user's own caret
  createEffect(() => {
    for (const userId of elements.tribeCarets().keys()) {
      const handle = tribeCaret(userId);
      const position = tribeCaretSpot(userId);
      if (handle === undefined) continue;
      if (position === undefined) {
        tribeCaretAt.delete(handle);
        continue;
      }
      // positions of other players re-run this: move only the carets whose
      // position changed
      const key = positionKey(position);
      if (tribeCaretAt.get(handle) === key) continue;
      tribeCaretAt.set(handle, key);
      try {
        handle.goTo({
          ...position,
          testDirection: getTestDirection(),
          animate: getConfig.smoothCaret !== "off",
        });
      } catch (e) {
        console.error(e);
      }
    }
  });

  return {
    isCaretShown,
    isMeasuring,
    trackTypoHintsLayout,
    firstRenderedWordIndex: shown.firstRenderedWordIndex,
    isWordRendered: shown.isWordRendered,
    firstMountedIndex: shown.firstMountedIndex,
  };
}
