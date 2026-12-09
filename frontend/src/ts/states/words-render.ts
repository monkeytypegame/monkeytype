import { batch } from "solid-js";
import { createStore, produce } from "solid-js/store";
import { createTrigger } from "../hooks/createTrigger";
import { createFrameBuffer } from "../utils/frame-buffer";
import type { Direction } from "../utils/strings";

/**
 * Display state of the test words (#words), made by createWordsRender. A view
 * cache: the event log stays the source of truth for input, TestWords for the
 * words themselves.
 *
 * Writers (input path) only touch a plain buffer. One shared animation frame
 * applies the buffer to the reactive store inside a batch, then runs the
 * flushed hooks against the updated DOM. replaceWords (restart, not the input
 * path) renders and runs the hooks right away.
 *
 * Exceptions, applied immediately: the first rendered word/line break indices
 * are only raised by layout code (line jump, tape scroll), so it can measure
 * the result. The typo hints layout is only invalidated outside the input
 * path (font, resize, layout).
 */

/** What rendering needs from a test word. */
export type WordToRender = { display: string; direction?: Direction };

export type RenderedWord = {
  index: number;
  text: string;
  /** undefined in zen: its letters come from the input and can mix directions */
  direction: Direction | undefined;
  input: string;
  /**
   * length of the input the test accepted. Shorter than `input` while stop on
   * letter shows the blocked letter: the caret and tape stay before it
   */
  acceptedLength: number;
  /** in-progress IME composition, active word only */
  composition: string;
  /** typed past (committed) */
  isTyped: boolean;
  /** followed by a line break (zen: typed newline) */
  endsLine: boolean;
};

export type WordsRenderState = {
  words: RenderedWord[];
  /** words below this index are not rendered (line jump, tape scroll) */
  firstRenderedWordIndex: number;
  /**
   * line breaks of words below this index are not rendered (line jump). Tape
   * scroll hides words only, their line breaks keep the lines in place
   */
  firstRenderedLineBreakIndex: number;
  /**
   * hidden words keep their line breaks: set once a word ends a line this test
   * (zen: typed newline), stays set after zen backspace
   */
  keepsLineBreaks: boolean;
  renderedActiveWordIndex: number;
  /**
   * zen test: letters come from the input only. Fixed per test at reset, so a
   * mode change doesn't re-render the current words before the restart
   */
  rendersLettersFromInput: boolean;
};

type Buffer = {
  truncateTo: number | undefined;
  appended: WordToRender[];
  inputs: Map<
    number,
    { input: string; composition: string; acceptedLength: number }
  >;
  activeWordIndex: number | undefined;
  /** last write wins */
  wordChange: "forward" | "back" | undefined;
  typed: Map<number, boolean>;
};

/** What a flush changed, for the layout. */
export type WordsFlush = {
  /** the words were replaced: lay them out from scratch */
  newWords: boolean;
  wordChange: "forward" | "back" | undefined;
  /** words whose input changed */
  updatedWords: number[];
};

/** A render source: its reactive state and its writers. */
export type WordsRender = {
  /** Read-only reactive view for the Words component. */
  state: Readonly<WordsRenderState>;
  /**
   * Runs `hook` after every flush and replaceWords, once the DOM reflects the
   * state. Returns the unregister.
   */
  onFlushed: (hook: (flushed: WordsFlush) => void) => () => void;
  /** Input written for a word that hasn't been flushed yet. */
  getPendingWordInput: (index: number) => string | undefined;
  appendRenderedWord: (word: WordToRender) => void;
  setWordInput: (
    index: number,
    input: string,
    composition?: string,
    /** stop on letter: `input` includes the blocked letter, this excludes it */
    acceptedLength?: number,
  ) => void;
  setActiveWord: (index: number, change?: "forward" | "back") => void;
  setWordTyped: (index: number, isTyped: boolean) => void;
  /** Drops all words from `length` on (zen backspace). */
  truncateWords: (length: number) => void;
  /**
   * Replaces the words (restart). Not for the input path: cancels a pending
   * flush, renders now and runs the flushed hooks, so the new words can be
   * measured right after. Call it outside a batch or effect: Solid holds the
   * DOM updates until those end, and the hooks would measure the old words.
   */
  replaceWords: (
    words: WordToRender[],
    options: {
      activeWordIndex: number;
      /** letters come from the input */
      zen?: boolean;
    },
  ) => void;
  /** Frees the words: cancels a pending flush, empties the state. */
  reset: () => void;
  /**
   * Tape scroll: stops rendering words below `index`, keeping their line
   * breaks. Not for the input path: renders synchronously so the caller can
   * measure the updated DOM.
   */
  setFirstRenderedWordIndex: (index: number) => void;
  /**
   * Line jump: stops rendering words below `index` and their line breaks. Not
   * for the input path, renders synchronously like setFirstRenderedWordIndex.
   */
  setFirstRenderedLine: (index: number) => void;
  /** Whether the word is rendered, as of the last flush. Reactive. */
  isWordRendered: (index: number) => boolean;
  /**
   * First word with anything mounted: its word, or only its line break
   * (tape). Reactive.
   */
  firstMountedIndex: () => number;
};

function emptyState(options: { zen?: boolean } = {}): WordsRenderState {
  return {
    words: [],
    firstRenderedWordIndex: 0,
    firstRenderedLineBreakIndex: 0,
    keepsLineBreaks: false,
    renderedActiveWordIndex: 0,
    rendersLettersFromInput: options.zen ?? false,
  };
}

/** Creates a render source for the Words component. */
export function createWordsRender(): WordsRender {
  const [store, setStore] = createStore<WordsRenderState>(emptyState());
  const flushedHooks = new Set<(flushed: WordsFlush) => void>();

  function runFlushedHooks(flushed: WordsFlush): void {
    for (const hook of flushedHooks) hook(flushed);
  }

  function createRenderedWord(index: number, word: WordToRender): RenderedWord {
    const text = word.display;
    return {
      index,
      text,
      direction: word.direction,
      input: "",
      acceptedLength: 0,
      composition: "",
      isTyped: false,
      // zen: from the input
      endsLine: !store.rendersLettersFromInput && text.includes("\n"),
    };
  }

  function applyBuffer(b: Buffer): void {
    batch(() => {
      let endsLine = false;
      // 1. structure: truncate, then append
      setStore(
        "words",
        produce((words) => {
          if (b.truncateTo !== undefined && b.truncateTo < words.length) {
            words.length = b.truncateTo;
          }
          for (const appended of b.appended) {
            const word = createRenderedWord(words.length, appended);
            endsLine ||= word.endsLine;
            words.push(word);
          }
        }),
      );
      // 2. letters
      for (const [index, { input, composition, acceptedLength }] of b.inputs) {
        if (store.words[index] === undefined) continue;
        if (store.rendersLettersFromInput) {
          const inputEndsLine = input.includes("\n");
          endsLine ||= inputEndsLine;
          setStore("words", index, {
            input,
            acceptedLength,
            composition,
            endsLine: inputEndsLine,
          });
        } else {
          setStore("words", index, { input, acceptedLength, composition });
        }
      }
      if (endsLine && !store.keepsLineBreaks) setStore("keepsLineBreaks", true);
      // 3. active index, typed
      if (b.activeWordIndex !== undefined) {
        setStore("renderedActiveWordIndex", b.activeWordIndex);
      }
      for (const [index, isTyped] of b.typed) {
        if (store.words[index] === undefined) continue;
        setStore("words", index, "isTyped", isTyped);
      }
    });

    // 4. imperative layout against the updated DOM
    runFlushedHooks({
      newWords: false,
      wordChange: b.wordChange,
      updatedWords: [...b.inputs.keys()],
    });
  }

  const buffer = createFrameBuffer<Buffer>(
    () => ({
      truncateTo: undefined,
      appended: [],
      inputs: new Map(),
      activeWordIndex: undefined,
      wordChange: undefined,
      typed: new Map(),
    }),
    applyBuffer,
  );

  return {
    state: store,
    onFlushed(hook) {
      flushedHooks.add(hook);
      return () => flushedHooks.delete(hook);
    },
    getPendingWordInput(index) {
      return buffer.peek().inputs.get(index)?.input;
    },
    appendRenderedWord(word) {
      buffer.write((b) => b.appended.push(word));
    },
    setWordInput(index, input, composition = "", acceptedLength) {
      buffer.write((b) =>
        b.inputs.set(index, {
          input,
          composition,
          acceptedLength: acceptedLength ?? input.length,
        }),
      );
    },
    setActiveWord(index, change) {
      buffer.write((b) => {
        b.activeWordIndex = index;
        if (change !== undefined) b.wordChange = change;
      });
    },
    setWordTyped(index, isTyped) {
      buffer.write((b) => b.typed.set(index, isTyped));
    },
    truncateWords(length) {
      const pending = buffer.peek();
      const committed = pending.truncateTo ?? store.words.length;
      if (length >= committed + pending.appended.length) return;
      buffer.write((b) => {
        if (length < committed) {
          b.truncateTo = length;
          b.appended = [];
        } else {
          b.appended.length = length - committed;
        }
        for (const index of [...b.inputs.keys()]) {
          if (index >= length) b.inputs.delete(index);
        }
        for (const index of [...b.typed.keys()]) {
          if (index >= length) b.typed.delete(index);
        }
      });
    },
    replaceWords(words, options) {
      buffer.clear();
      batch(() => {
        setStore(emptyState(options));
        const rendered = words.map((word, index) =>
          createRenderedWord(index, word),
        );
        setStore({
          words: rendered,
          keepsLineBreaks: rendered.some((word) => word.endsLine),
          renderedActiveWordIndex: options.activeWordIndex,
        });
      });
      runFlushedHooks({
        newWords: true,
        wordChange: undefined,
        updatedWords: [],
      });
    },
    reset() {
      buffer.clear();
      setStore(emptyState());
    },
    setFirstRenderedWordIndex(index) {
      setStore("firstRenderedWordIndex", (current) => Math.max(current, index));
    },
    setFirstRenderedLine(index) {
      batch(() => {
        setStore("firstRenderedWordIndex", (current) =>
          Math.max(current, index),
        );
        setStore("firstRenderedLineBreakIndex", (current) =>
          Math.max(current, index),
        );
      });
    },
    isWordRendered(index) {
      return index >= store.firstRenderedWordIndex;
    },
    firstMountedIndex() {
      // without line breaks, hidden words mount nothing
      return store.keepsLineBreaks
        ? store.firstRenderedLineBreakIndex
        : store.firstRenderedWordIndex;
    },
  };
}

const [trackTypoHintsLayout, triggerTypoHintsLayout] = createTrigger();

/** Re-runs the caller whenever typo hints have to re-measure their letters. */
export { trackTypoHintsLayout };

/**
 * Letter widths may have changed (font, resize): typo hints re-measure. Not
 * part of the input path, applies immediately.
 */
export function invalidateTypoHintsLayout(): void {
  triggerTypoHintsLayout();
}

/** The local test's render source, fed by the input path. */
export const localWordsRender = createWordsRender();

// the local test's state and writers, for the input path and Words
export const wordsRenderState = localWordsRender.state;
export const {
  appendRenderedWord,
  setWordInput,
  setActiveWord,
  setWordTyped,
  truncateWords,
  replaceWords,
  getPendingWordInput,
  setFirstRenderedWordIndex,
  setFirstRenderedLine,
  isWordRendered,
  firstMountedIndex,
} = localWordsRender;
export const resetWordsRender = localWordsRender.reset;
/**
 * Runs `hook` after every flush and replaceWords, once the DOM reflects the
 * store. Returns the unregister.
 */
export const onWordsFlushed = localWordsRender.onFlushed;
