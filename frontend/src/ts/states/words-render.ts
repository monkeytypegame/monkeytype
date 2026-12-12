import { batch } from "solid-js";
import { createStore, produce } from "solid-js/store";
import { createFrameBuffer } from "../utils/frame-buffer";
import type { Direction } from "../utils/strings";

/**
 * What a Words component renders: the words and the progress of the player it
 * follows on them (input, active word). A view cache: for the local test, the
 * event log stays the source of truth for input, TestWords for the words.
 *
 * Writers (input path) only touch a plain buffer. One shared animation frame
 * applies the buffer to the reactive store inside a batch, then runs the
 * flushed hooks against the updated DOM. replaceWords (restart, not the input
 * path) renders and runs the hooks right away.
 *
 * Which words and lines a Words shows (line jump, tape scroll) is that Words'
 * own layout state, not part of this.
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
  /**
   * bumped whenever the words are replaced or reset: layout state kept for
   * the previous words (first rendered word and line) no longer applies
   */
  generation: number;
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

/** A Words' render source: its reactive state and its writers. */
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
  /**
   * Registers the mounted Words' check of which words it renders (line jump,
   * tape scroll). Returns the unregister.
   */
  registerRenderedCheck: (check: (index: number) => boolean) => () => void;
  /**
   * Whether word `index` is rendered (not removed by a line jump or tape
   * scroll). True with no Words mounted.
   */
  isWordRendered: (index: number) => boolean;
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
};

function emptyState(
  generation: number,
  options: { zen?: boolean } = {},
): WordsRenderState {
  return {
    words: [],
    generation,
    keepsLineBreaks: false,
    renderedActiveWordIndex: 0,
    rendersLettersFromInput: options.zen ?? false,
  };
}

/** Creates a render source for a Words component. */
export function createWordsRender(): WordsRender {
  const [store, setStore] = createStore<WordsRenderState>(emptyState(0));
  const flushedHooks = new Set<(flushed: WordsFlush) => void>();
  let renderedCheck: ((index: number) => boolean) | undefined;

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
    registerRenderedCheck(check) {
      renderedCheck = check;
      return () => {
        // a remount may have registered a new check already
        if (renderedCheck === check) renderedCheck = undefined;
      };
    },
    isWordRendered(index) {
      return renderedCheck?.(index) ?? true;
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
        setStore(emptyState(store.generation + 1, options));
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
      setStore(emptyState(store.generation + 1));
    },
  };
}

let testWordRenderedCheck: ((index: number) => boolean) | undefined;

/**
 * Registers the test page's Words' check of which words it renders (line
 * jump, tape scroll). Returns the unregister.
 */
export function registerTestWordRenderedCheck(
  check: (index: number) => boolean,
): () => void {
  testWordRenderedCheck = check;
  return () => {
    // a remount may have registered a new check already
    if (testWordRenderedCheck === check) testWordRenderedCheck = undefined;
  };
}

/**
 * Whether the local test's word `index` is rendered on the test page (not
 * removed by a line jump or tape scroll). True with no Words mounted.
 */
export function isWordRendered(index: number): boolean {
  return testWordRenderedCheck?.(index) ?? true;
}

/** The local test's render source, fed by the input path. */
export const localWordsRender = createWordsRender();

// the local test's writers, for the input path and the test page
export const wordsRenderState = localWordsRender.state;
export const {
  appendRenderedWord,
  setWordInput,
  setActiveWord,
  setWordTyped,
  truncateWords,
  replaceWords,
  getPendingWordInput,
} = localWordsRender;
export const resetWordsRender = localWordsRender.reset;
