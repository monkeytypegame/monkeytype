import { EventLog } from "../../../../src/ts/test/engine/events/types";

/** A log using every event type and optional flag, starting before the test. */
export const log: EventLog = {
  version: 1,
  context: {
    targetWords: ["hello", "world"],
    mode: "time",
    mode2: "60",
    customTextLimitMode: "word",
    customTextLimitValue: 2,
    isFunboxWithNospacePropertyActive: true,
    bailedOut: false,
    hasKorean: false,
  },
  events: [
    // pre-start keydown: negative testMs
    {
      type: "keydown",
      testMs: -12.34,
      data: { code: "KeyH", ctrl: true, shift: true, alt: true, meta: true },
    },
    { type: "timer", testMs: 0, data: { event: "start", timer: 0, date: 1 } },
    {
      type: "input",
      testMs: 0,
      data: {
        charIndex: 0,
        wordIndex: 0,
        inputValue: "h",
        inputType: "insertText",
        data: "h",
        correct: true,
        isCompositionEnding: true,
        inputStopped: true,
        commitsWord: true,
        lastWord: true,
        automatic: true,
      },
    },
    {
      type: "keyup",
      testMs: 80.07,
      data: { code: "KeyH", shift: true, estimated: true },
    },
    {
      type: "composition",
      testMs: 90.1,
      data: { event: "start", wordIndex: 0 },
    },
    {
      type: "composition",
      testMs: 95.55,
      data: { event: "update", data: "ㅎ", wordIndex: 0 },
    },
    {
      type: "input",
      testMs: 120.99,
      data: {
        charIndex: 0,
        wordIndex: 0,
        inputValue: "",
        inputType: "deleteContentBackward",
        clearedNextWord: true,
      },
    },
    {
      type: "timer",
      testMs: 1000.01,
      data: { event: "step", timer: 1, drift: 0.01, slowTimer: true },
    },
    {
      type: "timer",
      testMs: 2000.3,
      data: { event: "step", timer: 2, catchup: true },
    },
    { type: "keydown", testMs: 2000.3, data: { code: "NoCode3" } },
    {
      type: "timer",
      testMs: 60000,
      data: { event: "end", timer: 60, date: 60001 },
    },
  ],
};
