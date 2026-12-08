import { createMemo, createRoot } from "solid-js";
import { createStore, reconcile, unwrap } from "solid-js/store";
import { Config as ConfigType } from "@monkeytype/schemas/configs";
import { CustomTextSettings } from "@monkeytype/schemas/results";
import { getConfig } from "../../config/store";
import { getSelectedQuoteId } from "../../states/test";
import { canQuickRestart } from "../../utils/quick-restart";
import {
  type CustomTextIndicator,
  getCustomTextIndicator,
  getCustomTextSettings,
} from "./custom-text";

/**
 * The config keys a test is generated with: the ones flagged
 * `changeRequiresRestart` in the config metadata, `true` or a function (a spec
 * checks they match).
 * Changing one restarts the test.
 */
export const TEST_SETTINGS_KEYS = [
  "punctuation",
  "numbers",
  "words",
  "time",
  "mode",
  "quoteLength",
  "language",
  "difficulty",
  "minWpm",
  "minWpmCustomSpeed",
  "minAcc",
  "minAccCustom",
  "minBurst",
  "minBurstCustomSpeed",
  "britishEnglish",
  "funbox",
  "customLayoutfluid",
  "customPolyglot",
  "strictSpace",
  "stopOnError",
  "lazyMode",
  "codeUnindentOnBackspace",
] as const satisfies readonly (keyof ConfigType)[];

export type TestSettingsKey = (typeof TEST_SETTINGS_KEYS)[number];

/**
 * The settings the current test was generated with. Everything that runs or
 * renders the test reads these, not live config, so a change shows only in
 * the next test: the old test fades out as it was.
 */
export type TestSettings = Pick<ConfigType, TestSettingsKey> & {
  customText: CustomTextSettings;
  /** The saved text the custom text is, if any. */
  customTextIndicator: CustomTextIndicator | undefined;
  selectedQuoteId: number;
};

// plain copies: config values are store proxies, and the snapshot must not
// follow later writes
function copy<T>(value: T): T {
  return structuredClone(unwrap(value));
}

function snapshot(): TestSettings {
  const config = Object.fromEntries(
    TEST_SETTINGS_KEYS.map((key) => [key, copy(getConfig[key])]),
  ) as Pick<ConfigType, TestSettingsKey>;
  return {
    ...config,
    customText: copy(getCustomTextSettings()),
    customTextIndicator: copy(getCustomTextIndicator()),
    selectedQuoteId: getSelectedQuoteId(),
  };
}

// until the first restart takes them (every test starts with one)
const [testSettings, setTestSettings] = createStore<TestSettings>({
  ...(Object.fromEntries(
    TEST_SETTINGS_KEYS.map((key) => [key, copy(getConfig[key])]),
  ) as Pick<ConfigType, TestSettingsKey>),
  customText: {
    text: [],
    mode: "repeat",
    limit: { mode: "word", value: 0 },
    pipeDelimiter: false,
  },
  customTextIndicator: undefined,
  selectedQuoteId: 1,
});

/** The settings the current test was generated with. Reactive. */
export function getTestSettings(): Readonly<TestSettings> {
  return testSettings;
}

/**
 * Seconds the current test counts down from: time mode, or a custom text
 * limited by time. Undefined for a test limited by words. 0 means no limit.
 */
export function getTestTimeLimit(): number | undefined {
  if (testSettings.mode === "time") return testSettings.time;
  if (
    testSettings.mode === "custom" &&
    testSettings.customText.limit.mode === "time"
  ) {
    return testSettings.customText.limit.value;
  }
  return undefined;
}

/**
 * The restart's generation only (test-logic init): retakes the test settings
 * from config and the custom text, right before the words are generated.
 */
export function takeTestSettings(): void {
  setTestSettings(reconcile(snapshot()));
}

/**
 * The current test is long, too long to quick restart (eg. 1000+ words, 15+
 * minutes, a long custom text): restarting it asks for more. Reactive.
 */
export const isLongTest = createRoot(() =>
  createMemo(
    () =>
      !canQuickRestart(
        testSettings.mode,
        testSettings.words,
        testSettings.time,
        testSettings.customText,
        testSettings.customTextIndicator?.isLong ?? false,
      ),
  ),
);
