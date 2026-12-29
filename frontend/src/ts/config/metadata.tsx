import { checkCompatibility } from "@monkeytype/funbox";
import * as ConfigSchemas from "@monkeytype/schemas/configs";
import { KnownFontName } from "@monkeytype/schemas/fonts";
import { areUnsortedArraysEqual } from "@monkeytype/util/arrays";
import { roundTo1 } from "@monkeytype/util/numbers";
import { typedKeys } from "@monkeytype/util/objects";
import { JSXElement } from "solid-js";

import { isAuthenticated } from "../auth/state";
import { getDefaultConfig } from "../constants/default-config";
import { Fonts } from "../constants/fonts";
import { getCustomThemes } from "../queries/custom-themes";
import { setPrefersArabicLazyMode } from "../states/lazy-mode";
import { showNoticeNotification } from "../states/notifications";
import { setRandomTheme } from "../theme/state";
import { FaObject } from "../types/font-awesome";
import { Validation } from "../types/validation";
import { isDevEnvironment } from "../utils/env";
import { reloadAfter } from "../utils/misc";
import { capitalizeFirstLetter } from "../utils/strings";
import { getTribeMode } from "../utils/tribe";
import { DeepReadonly } from "../utils/types";
import { get as getTypingSpeedUnit } from "../utils/typing-speed-units";
import { getOptions } from "../utils/zod";
import {
  canSetFunboxWithConfig,
  getFunboxUnsupportedReason,
} from "./funbox-validation";
import { getConfig } from "./store";
// type SetBlock = {
//   [K in keyof ConfigSchemas.Config]?: ConfigSchemas.Config[K][];
// };

// type RequiredConfig = {
//   [K in keyof ConfigSchemas.Config]?: ConfigSchemas.Config[K];
// };

export type OptionMetadata = {
  displayString?: string;
  fa?: FaObject;
  visible?: boolean;
};

export type CommandlineInputMetadata<K extends keyof ConfigSchemas.Config> = {
  alias?: string;
  display?: string;
  minimumSearchQuery?: string;
  available?: () => boolean | Promise<boolean>;
  defaultValue?: () => string;
  /**
   * default value for missing validation is `{schema:true}`
   */
  validation?: Omit<Validation<ConfigSchemas.Config[K]>, "schema"> & {
    schema?: true;
  };
  configValue?: ConfigSchemas.Config[K];
  inputValueConvert: ConfigSchemas.Config[K] extends string
    ? ((val: string) => string) | undefined
    : (val: string) => ConfigSchemas.Config[K];
};

export type CommandlineSecondaryInputMetadata<
  K extends keyof ConfigSchemas.Config,
> = {
  secondKey: K;
} & CommandlineInputMetadata<K>;

export type CommandlineSubgroupMetadata<K extends keyof ConfigSchemas.Config> =
  {
    alias?: (value: ConfigSchemas.Config[K]) => string;
    display?: (value: ConfigSchemas.Config[K]) => string;
    configValueMode?: (value: ConfigSchemas.Config[K]) => "include" | undefined;
    isVisible?: (value: ConfigSchemas.Config[K]) => boolean;
    isAvailable?: (
      value: ConfigSchemas.Config[K],
    ) => (() => boolean) | undefined;
    customData?: (
      value: ConfigSchemas.Config[K],
    ) => Record<string, string | boolean>;
    options: "fromSchema" | ConfigSchemas.Config[K][];
  };

// side effects (afterExec, hover) live in commandline/config-actions
export type CommandlineMetadata<
  K extends keyof ConfigSchemas.Config,
  K2 extends keyof ConfigSchemas.Config = keyof ConfigSchemas.Config,
> = {
  alias?: string;
  display?: string;
  isVisible?: boolean;
  minimumSearchQuery?: string;
  available?: () => boolean | Promise<boolean>;
  input?:
    | CommandlineInputMetadata<K>
    | CommandlineSecondaryInputMetadata<K2>
    // oxlint-disable-next-line no-generated-empty-object-type -- {} means "no input"
    | Record<never, never>;
  subgroup?: CommandlineSubgroupMetadata<K>;
};

export type ConfigMetadata<K extends keyof ConfigSchemas.Config> = {
  /**
   * The config key that this metadata is for
   */
  key: K;

  /**
   * Optional display string for the config key.
   */
  displayString?: string;
  /**
   * Should the config change trigger a resize event? handled in config/setters.ts
   */
  triggerResize?: true;

  description?: string | JSXElement;

  /**
   * Fa object (icon)
   */
  fa: FaObject;

  optionsMetadata?: ConfigSchemas.Config[K] extends string | number | symbol
    ? Record<ConfigSchemas.Config[K], OptionMetadata>
    : ConfigSchemas.Config[K] extends boolean
      ? Partial<{
          true: OptionMetadata;
          false: OptionMetadata;
        }>
      : never;

  // commandline?: {
  //   displayValues?: ConfigSchemas.Config[K] extends string | number | symbol
  //     ? Partial<Record<ConfigSchemas.Config[K], string>>
  //     : never;
  // };

  /**
   * Group that this config belongs to. Used for partial presets
   */
  group: ConfigSchemas.ConfigGroupName;

  /**
   * Is a test restart required after this config change? A function narrows
   * it to the configs where the setting matters (eg. only while a funbox is
   * active). Either way the key is a test setting.
   */
  changeRequiresRestart:
    | boolean
    | ((config: DeepReadonly<ConfigSchemas.Config>) => boolean);
  /**
   * Is blocked in tribe lobbies? Meaning it can only be changed if tribeOverride is true
   */
  tribeBlocked?: true;
  /**
   * Optional function that checks if the config value is blocked from being set.
   * Returns true if setting the config value should be blocked.
   * @param options - The options object containing the value being set and the current config.
   */
  isBlocked?: (options: {
    value: ConfigSchemas.Config[K];
    currentConfig: DeepReadonly<ConfigSchemas.Config>;
  }) => boolean;
  /**
   * Optional function to override the value before setting it.
   * Returns the modified value.
   * @param options - The options object containing the value being set, the current value, and the current config.
   * @returns The modified value to be set for the config key.
   */
  overrideValue?: (options: {
    value: ConfigSchemas.Config[K];
    currentValue: DeepReadonly<ConfigSchemas.Config[K]>;
    currentConfig: DeepReadonly<ConfigSchemas.Config>;
  }) => ConfigSchemas.Config[K];
  /**
   * Optional function to override other config values before this one is set.
   * Returns an object with the config keys and their new values.
   * @param options - The options object containing the value being set and the current config.
   */
  overrideConfig?: (options: {
    value: ConfigSchemas.Config[K];
    currentConfig: DeepReadonly<ConfigSchemas.Config>;
  }) => Partial<ConfigSchemas.Config>;
  /**
   * Optional function that is called after the config value is set.
   * It can be used to perform additional actions, like reloading the page.
   * @param options - The options object containing the nosave flag and the current config.
   */
  afterSet?: (options: {
    nosave: boolean;
    currentConfig: DeepReadonly<ConfigSchemas.Config>;
  }) => void;
  /**
   * Commandline command generated for this config key. `null` when the key has no generated command (set elsewhere, or a hand-built list).
   */
  // oxlint-disable-next-line no-explicit-any -- any secondKey, each typed by its own value
  commandline: CommandlineMetadata<K, any> | null;
};

export type ConfigMetadataObject = {
  [K in keyof ConfigSchemas.Config]: ConfigMetadata<K>;
};

//todo:
// maybe have generic set somehow handle test restarting

const caretOptionsMetadata = {
  banana: {
    visible: false,
  },
  carrot: {
    visible: false,
  },
  monkey: {
    visible: false,
  },
  block: {},
  off: {},
  default: {},
  outline: {},
  underline: {},
};
// picking a theme by hand turns auto switch off. whole-config applies set
// autoSwitchTheme last, so it is still the default (off) when this runs there
function disableAutoSwitchTheme(
  currentConfig: DeepReadonly<ConfigSchemas.Config>,
): Partial<ConfigSchemas.Config> {
  if (!currentConfig.autoSwitchTheme) return {};
  showNoticeNotification("Auto switch theme disabled");
  return { autoSwitchTheme: false };
}

const configMetadataEntries = {
  // test
  punctuation: {
    key: "punctuation",
    fa: {
      icon: "fa-at",
    },
    changeRequiresRestart: true,
    tribeBlocked: true,
    group: "test",
    overrideValue: ({ value, currentConfig }) => {
      if (currentConfig.mode === "quote") {
        return false;
      }
      return value;
    },
    commandline: {
      subgroup: {
        options: "fromSchema",
      },
    },
  },
  numbers: {
    key: "numbers",
    fa: {
      icon: "fa-hashtag",
    },
    changeRequiresRestart: true,
    tribeBlocked: true,
    group: "test",
    overrideValue: ({ value, currentConfig }) => {
      if (currentConfig.mode === "quote") {
        return false;
      }
      return value;
    },
    commandline: {
      subgroup: {
        options: "fromSchema",
      },
    },
  },
  words: {
    key: "words",
    fa: { icon: "fa-font" },
    displayString: "word count",
    changeRequiresRestart: true,
    tribeBlocked: true,
    group: "test",
    overrideConfig: ({ currentConfig }) => {
      if (currentConfig.mode !== "words") {
        return {
          mode: "words",
        };
      }
      return {};
    },
    commandline: {
      alias: "words",
      subgroup: {
        options: [10, 25, 50, 100],
      },
      input: {
        inputValueConvert: Number,
      },
    },
  },
  time: {
    key: "time",
    fa: { icon: "fa-clock" },
    changeRequiresRestart: true,
    tribeBlocked: true,
    displayString: "time",
    group: "test",
    overrideConfig: ({ currentConfig }) => {
      if (currentConfig.mode !== "time") {
        return {
          mode: "time",
        };
      }
      return {};
    },
    commandline: {
      subgroup: {
        options: [15, 30, 60, 120],
      },
      input: {
        inputValueConvert: Number,
      },
    },
  },
  mode: {
    key: "mode",
    fa: { icon: "fa-bars" },
    changeRequiresRestart: true,
    tribeBlocked: true,
    optionsMetadata: {
      time: {
        fa: { icon: "fa-clock" },
      },
      words: {
        fa: { icon: "fa-font" },
      },
      quote: {
        fa: { icon: "fa-quote-left" },
      },
      zen: {
        fa: { icon: "fa-mountain" },
      },
      custom: {
        fa: { icon: "fa-wrench" },
      },
    },
    group: "test",
    overrideConfig: ({ value }) => {
      if (value === "custom" || value === "quote" || value === "zen") {
        return {
          numbers: false,
          punctuation: false,
        };
      }
      return {};
    },
    afterSet: ({ currentConfig }) => {
      if (currentConfig.mode === "zen" && currentConfig.paceCaret !== "off") {
        showNoticeNotification(`Pace caret will not work with zen mode.`);
      }
    },
    commandline: {
      subgroup: {
        options: "fromSchema",
      },
    },
  },
  quoteLength: {
    key: "quoteLength",
    fa: { icon: "fa-quote-right" },
    displayString: "quote length",
    changeRequiresRestart: true,
    tribeBlocked: true,
    group: "test",
    overrideConfig: ({ currentConfig }) => {
      if (currentConfig.mode !== "quote") {
        return {
          mode: "quote",
        };
      }
      return {};
    },
    commandline: {
      alias: "quotes",
      subgroup: {
        options: [[0, 1, 2, 3], [0], [1], [2], [3], [-3]],
        configValueMode: () => "include",
        isAvailable: (value) => {
          if (value[0] === -3) {
            return isAuthenticated;
          }
          return undefined;
        },
        display: (value) => {
          if (areUnsortedArraysEqual(value, [0, 1, 2, 3])) {
            return "all";
          }

          const map: Record<number, string> = {
            0: "short",
            1: "medium",
            2: "long",
            3: "thicc",
            "-3": "favorite",
          };

          return map[value[0] as number] as string;
        },
      },
    },
  },
  language: {
    key: "language",
    fa: { icon: "fa-language" },
    displayString: "language",
    changeRequiresRestart: true,
    tribeBlocked: true,
    group: "test",
    description: "Change in which language you want to type.",
    commandline: {
      subgroup: {
        options: "fromSchema",
      },
    },
  },
  burstHeatmap: {
    key: "burstHeatmap",
    fa: { icon: "fa-fire" },
    displayString: "word burst heatmap",
    changeRequiresRestart: false,
    group: "test",
    // set on the result screen
    commandline: null,
  },

  //tribe
  tribeDelta: {
    key: "tribeDelta",
    fa: { icon: "fa-users" },
    displayString: "tribe delta",
    changeRequiresRestart: false,
    group: "tribe",
    description: `Display the speed difference to the leader / person in second place (depending on your position in the race).`,
    commandline: {
      minimumSearchQuery: "tribe",
      available: (): boolean => getTribeMode() !== "disabled",
      subgroup: {
        options: "fromSchema",
      },
    },
  },
  tribeCarets: {
    key: "tribeCarets",
    fa: { icon: "fa-users" },
    displayString: "tribe carets",
    changeRequiresRestart: false,
    group: "tribe",
    optionsMetadata: {
      off: {},
      noNames: { displayString: "no names" },
      on: {},
      avatars: {},
      avatarsAndNames: { displayString: "avatars & names" },
    },
    description:
      "Display carets for other players during the race, with their names, their discord avatars, both, or neither.",
    commandline: {
      minimumSearchQuery: "tribe",
      available: (): boolean => getTribeMode() !== "disabled",
      subgroup: {
        options: "fromSchema",
      },
    },
  },
  tribeSavePractice: {
    key: "tribeSavePractice",
    fa: { icon: "fa-save" },
    displayString: "tribe save practice",
    changeRequiresRestart: false,
    group: "tribe",
    description:
      "Save the practice tests you type while waiting for players in matchmaking.",
    optionsMetadata: {
      true: { displayString: "save" },
      false: { displayString: "don't save" },
    },
    commandline: {
      minimumSearchQuery: "tribe",
      available: (): boolean => getTribeMode() !== "disabled",
      subgroup: {
        options: "fromSchema",
      },
    },
  },
  tribeSounds: {
    key: "tribeSounds",
    fa: { icon: "fa-volume-up" },
    displayString: "tribe sounds",
    changeRequiresRestart: false,
    group: "tribe",
    description:
      "Play sounds for what happens in Tribe: players joining, chat messages, the countdown, results and more. They follow the sound volume.",
    commandline: {
      minimumSearchQuery: "tribe",
      available: (): boolean => getTribeMode() !== "disabled",
      subgroup: {
        options: "fromSchema",
      },
    },
  },

  // behavior
  difficulty: {
    key: "difficulty",
    fa: { icon: "fa-star" },
    changeRequiresRestart: true,
    tribeBlocked: true,
    group: "behavior",
    description:
      "Normal is the classic typing test experience. Expert fails the test if you submit (press space) an incorrect word. Master fails if you press a single incorrect key (meaning you have to achieve 100% accuracy).",
    commandline: {
      subgroup: {
        options: "fromSchema",
      },
    },
  },
  quickRestart: {
    key: "quickRestart",
    fa: { icon: "fa-redo-alt" },
    displayString: "quick restart",
    changeRequiresRestart: false,
    group: "behavior",
    description:
      'Press tab, esc or enter to quickly restart the test, or to quickly jump to the test page. These options disable tab navigation on most parts of the website. Using the "esc" option will move opening the commandline to the tab key.',
    commandline: {
      subgroup: {
        options: "fromSchema",
      },
    },
  },
  repeatQuotes: {
    key: "repeatQuotes",
    fa: { icon: "fa-sync-alt" },
    displayString: "repeat quotes",
    changeRequiresRestart: false,
    group: "behavior",
    description:
      "This setting changes the restarting behavior when typing in quote mode. Changing it to 'typing' will repeat the quote if you restart while typing.",
    commandline: {
      subgroup: {
        options: "fromSchema",
      },
    },
  },
  resultSaving: {
    key: "resultSaving",
    fa: { icon: "fa-save" },
    displayString: "result saving",
    changeRequiresRestart: false,
    group: "behavior",
    description:
      'Set this setting to "off" in case you want to practice without saving new results to your account and affecting your statistics.',
    commandline: {
      subgroup: {
        options: "fromSchema",
        alias: (val) => (val ? "enabled" : "disabled"),
      },
      alias: "results practice incognito",
    },
  },
  blindMode: {
    key: "blindMode",
    fa: { icon: "fa-eye-slash" },
    optionsMetadata: {
      true: {
        // Use an `&ensp;` here so that the `on` button for blind mode will
        // have the same height on both Chromium and Firefox.
        displayString: " ",
      },
    },
    displayString: "blind mode",
    changeRequiresRestart: false,
    group: "behavior",
    description:
      "No errors or incorrect words are highlighted. Helps you to focus on raw speed. If enabled, quick end is recommended.",
    commandline: {
      subgroup: {
        options: "fromSchema",
        // settings shows " " for "on" (button height), keep a readable label here
        display: (value) => (value ? "on" : "off"),
      },
    },
  },
  alwaysShowWordsHistory: {
    key: "alwaysShowWordsHistory",
    fa: { icon: "fa-align-left" },
    displayString: "always show words history",
    changeRequiresRestart: false,
    group: "behavior",
    description:
      "This option will automatically show the words history at the end of the test. Can cause slight lag with a lot of words.",
    commandline: {
      subgroup: {
        options: "fromSchema",
      },
    },
  },
  singleListCommandLine: {
    key: "singleListCommandLine",
    fa: { icon: "fa-list" },
    displayString: "single list command line",
    changeRequiresRestart: false,
    group: "behavior",
    description:
      "When enabled, it will show the command line with all commands in a single list instead of submenu arrangements. Selecting 'manual' will expose all commands only after typing >.",
    commandline: {
      subgroup: {
        options: "fromSchema",
      },
    },
  },
  minWpm: {
    key: "minWpm",
    fa: { icon: "fa-bomb" },
    displayString: "min speed",
    changeRequiresRestart: true,
    tribeBlocked: true,
    group: "behavior",
    description:
      "Automatically fails a test if your speed falls below a threshold.",
    commandline: {
      alias: "wpm minimum",
      subgroup: {
        options: ["off"],
      },
      input: {
        configValue: "custom",
        secondKey: "minWpmCustomSpeed",
        inputValueConvert: (value) => {
          let newVal = Number(value);
          newVal = getTypingSpeedUnit(getConfig.typingSpeedUnit).toWpm(newVal);
          return newVal;
        },
      },
    },
  },
  minWpmCustomSpeed: {
    key: "minWpmCustomSpeed",
    fa: { icon: "fa-bomb" },
    displayString: "min speed custom",
    changeRequiresRestart: true,
    tribeBlocked: true,
    group: "behavior",
    overrideConfig: ({ currentConfig }) => {
      if (currentConfig.minWpm !== "custom") {
        return {
          minWpm: "custom",
        };
      }
      return {};
    },
    // set through the minWpm command's custom input
    commandline: null,
  },
  minAcc: {
    key: "minAcc",
    fa: { icon: "fa-bomb" },
    displayString: "min accuracy",
    changeRequiresRestart: true,
    tribeBlocked: true,
    group: "behavior",
    description:
      "Automatically fails a test if your accuracy falls below a threshold.",
    commandline: {
      alias: "minimum",
      subgroup: {
        options: ["off"],
      },
      input: {
        configValue: "custom",
        secondKey: "minAccCustom",
        inputValueConvert: (value) => {
          return Number(value);
        },
      },
    },
  },
  minAccCustom: {
    key: "minAccCustom",
    fa: { icon: "fa-bomb" },
    displayString: "min accuracy custom",
    changeRequiresRestart: true,
    tribeBlocked: true,
    group: "behavior",
    overrideConfig: ({ currentConfig }) => {
      if (currentConfig.minAcc !== "custom") {
        return {
          minAcc: "custom",
        };
      }
      return {};
    },
    // set through the minAcc command's custom input
    commandline: null,
  },
  minBurst: {
    key: "minBurst",
    fa: { icon: "fa-bomb" },
    displayString: "min word burst",
    changeRequiresRestart: true,
    tribeBlocked: true,
    group: "behavior",
    description:
      "Automatically fails a test if your raw for a single word falls below this threshold. Selecting 'flex' allows for this threshold to automatically decrease for longer words.",
    // hand-built list (min-burst): it has 2 nested inputs
    commandline: null,
  },
  minBurstCustomSpeed: {
    key: "minBurstCustomSpeed",
    fa: { icon: "fa-bomb" },
    displayString: "min word burst custom speed",
    changeRequiresRestart: true,
    tribeBlocked: true,
    group: "behavior",
    // set through the min burst list's custom inputs
    commandline: null,
  },
  britishEnglish: {
    key: "britishEnglish",
    fa: { icon: "fa-language" },
    displayString: "british english",
    changeRequiresRestart: true,
    group: "behavior",
    description:
      "When enabled, the website will use the British spelling instead of American. Note that this might not replace all words correctly. If you find any issues, please let us know.",
    commandline: {
      subgroup: {
        options: "fromSchema",
      },
    },
  },
  funbox: {
    key: "funbox",
    fa: { icon: "fa-gamepad" },
    changeRequiresRestart: true,
    tribeBlocked: true,
    group: "behavior",
    description:
      "These are special modes that change the website in some special way (by altering the word generation, behavior of the website or the looks). Give each one of them a try!",
    isBlocked: ({ value, currentConfig }) => {
      if (!checkCompatibility(value)) {
        showNoticeNotification(
          `${capitalizeFirstLetter(
            value.join(", "),
          )} is an invalid combination of funboxes`,
        );
        return true;
      }

      for (const funbox of value) {
        const unsupportedReason = getFunboxUnsupportedReason(funbox);
        if (unsupportedReason !== undefined) {
          showNoticeNotification(unsupportedReason, { durationMs: 5000 });
          return true;
        }
      }

      for (const funbox of value) {
        const check = canSetFunboxWithConfig(funbox, currentConfig);
        if (!check.ok) {
          showNoticeNotification(
            `"${funbox}" cannot be enabled with the current config`,
          );
          return true;
        }
      }

      return false;
    },
    // hand-built list (funbox): a special non schema command at the top clears funboxes
    commandline: null,
  },
  customLayoutfluid: {
    key: "customLayoutfluid",
    fa: { icon: "fa-tint" },
    displayString: "custom layoutfluid",
    changeRequiresRestart: (config) => config.funbox.includes("layoutfluid"),
    tribeBlocked: true,
    group: "behavior",
    description:
      "Select which layouts you want the layoutfluid funbox to cycle through.",
    overrideValue: ({ value }) => {
      return Array.from(new Set(value));
    },
    commandline: {
      input: {
        defaultValue: () => {
          return getConfig.customLayoutfluid.join(" ");
        },
        inputValueConvert: (val) =>
          val.trim().split(" ") as ConfigSchemas.CustomLayoutFluid,
      },
    },
  },
  customPolyglot: {
    key: "customPolyglot",
    fa: { icon: "fa-language" },
    displayString: "polyglot languages",
    changeRequiresRestart: true,
    tribeBlocked: true,
    group: "behavior",
    description: "Select which languages you want the polyglot funbox to use.",
    overrideValue: ({ value }) => {
      return Array.from(new Set(value));
    },
    commandline: {
      input: {
        defaultValue: () => {
          return getConfig.customPolyglot.join(" ");
        },
        inputValueConvert: (val) =>
          val.trim().split(" ") as ConfigSchemas.CustomPolyglot,
      },
    },
  },

  // input
  freedomMode: {
    key: "freedomMode",
    fa: { icon: "fa-feather-alt" },
    changeRequiresRestart: false,
    displayString: "freedom mode",
    group: "input",
    description:
      "Allows you to delete any word, even if it was typed correctly.",
    overrideConfig: ({ value }) => {
      if (value) {
        return {
          confidenceMode: "off",
        };
      }
      return {};
    },
    commandline: {
      subgroup: {
        options: "fromSchema",
      },
    },
  },
  strictSpace: {
    key: "strictSpace",
    fa: { icon: "fa-minus" },
    displayString: "strict space",
    changeRequiresRestart: true,
    group: "input",
    description:
      "Pressing space at the beginning of a word will insert a space character when this mode is enabled.",
    commandline: {
      subgroup: {
        options: "fromSchema",
      },
    },
  },
  oppositeShiftMode: {
    key: "oppositeShiftMode",
    fa: { icon: "fa-exchange-alt" },
    displayString: "opposite shift mode",
    changeRequiresRestart: false,
    group: "input",
    description:
      'This mode will force you to use opposite shift keys for shifting. Using an incorrect one will count as an error. This feature ignores keys in locations B, Y, and ^ because many people use the other hand for those keys. If you\'re using external software to emulate your layout (including QMK), you should use the "keymap" mode - the standard "on" will not work. This will enforce opposite shift based on the "keymap layout" setting.',
    commandline: {
      subgroup: {
        options: "fromSchema",
      },
    },
  },
  stopOnError: {
    key: "stopOnError",
    fa: { icon: "fa-hand-paper" },
    displayString: "stop on error",
    changeRequiresRestart: true,
    tribeBlocked: true,
    group: "input",
    description:
      "Letter mode will stop input when pressing any incorrect letters. Word mode will not allow you to continue to the next word until you correct all mistakes.",
    overrideConfig: ({ value }) => {
      if (value !== "off") {
        return {
          confidenceMode: "off",
          deleteOnError: "off",
        };
      }
      return {};
    },
    commandline: {
      subgroup: {
        options: "fromSchema",
      },
    },
  },
  deleteOnError: {
    key: "deleteOnError",
    fa: { icon: "fa-eraser" },
    displayString: "delete on error",
    changeRequiresRestart: false,
    group: "input",
    description:
      "Letter mode will automatically delete the incorrect character and the one before it. Word mode will delete the entire current word. The hard variants will additionally jump back to the previous word if you make a mistake on the first character.",
    overrideConfig: ({ value }) => {
      if (value !== "off") {
        return {
          confidenceMode: "off",
          stopOnError: "off",
        };
      }
      return {};
    },
    commandline: {
      subgroup: {
        options: "fromSchema",
      },
    },
  },
  confidenceMode: {
    key: "confidenceMode",
    fa: { icon: "fa-backspace" },
    displayString: "confidence mode",
    changeRequiresRestart: false,
    group: "input",
    description:
      "When enabled, you will not be able to go back to previous words to fix mistakes. When turned up to the max, you won't be able to backspace at all.",
    overrideConfig: ({ value }) => {
      if (value !== "off") {
        return {
          freedomMode: false,
          stopOnError: "off",
          deleteOnError: "off",
        };
      }
      return {};
    },
    commandline: {
      subgroup: {
        options: "fromSchema",
      },
    },
  },
  quickEnd: {
    key: "quickEnd",
    fa: { icon: "fa-step-forward" },
    displayString: "quick end",
    changeRequiresRestart: false,
    group: "input",
    description:
      "This only applies to the words mode - when enabled, the test will end as soon as the last word has been typed, even if it's incorrect. When disabled, you need to manually confirm the last incorrect entry with a space.",
    commandline: {
      subgroup: {
        options: "fromSchema",
      },
    },
  },
  indicateTypos: {
    key: "indicateTypos",
    fa: { icon: "fa-exclamation" },
    displayString: "indicate typos",
    changeRequiresRestart: false,
    group: "input",
    description:
      'Shows typos that you\'ve made. "Below" shows what you typed below the letters, "replace" will replace the letters with the ones you typed and "both" will do the same as replace and below, but it will show the correct letters below your mistakes.',
    commandline: {
      subgroup: {
        options: "fromSchema",
      },
    },
  },
  compositionDisplay: {
    key: "compositionDisplay",
    fa: { icon: "fa-language" },
    displayString: "composition display",
    changeRequiresRestart: false,
    group: "input",
    description:
      'Change how composition is displayed. "off" will just underline the letter if composition is active. "below" will show the composed character below the test. "replace" will replace the letter in the test with the composed character.',
    commandline: {
      subgroup: {
        options: "fromSchema",
      },
    },
  },
  hideExtraLetters: {
    key: "hideExtraLetters",
    fa: { icon: "fa-eye-slash" },
    displayString: "hide extra letters",
    changeRequiresRestart: false,
    group: "input",
    description:
      "Hides extra letters. This will completely avoid words jumping lines (due to changing width), but might feel a bit confusing when you press a key and nothing happens.",
    commandline: {
      subgroup: {
        options: "fromSchema",
      },
    },
  },
  lazyMode: {
    key: "lazyMode",
    fa: { icon: "fa-couch" },
    displayString: "lazy mode",
    changeRequiresRestart: true,
    tribeBlocked: true,
    group: "input",
    description:
      "Replaces accents / diacritics / special characters with their normal letter equivalents.",
    // remember the user's choice for arabic (writes that save are the user's)
    afterSet: ({ nosave, currentConfig }) => {
      if (!nosave && currentConfig.language.startsWith("arabic")) {
        setPrefersArabicLazyMode(currentConfig.lazyMode);
      }
    },
    commandline: {
      subgroup: {
        options: "fromSchema",
      },
    },
  },
  layout: {
    key: "layout",
    fa: { icon: "fa-keyboard" },
    displayString: "layout",
    changeRequiresRestart: false,
    group: "input",
    description:
      "With this setting you can emulate other layouts. This setting is best kept off, as it can break things like dead keys and alt layers.",
    commandline: {
      subgroup: {
        options: "fromSchema",
      },
    },
  },
  codeUnindentOnBackspace: {
    key: "codeUnindentOnBackspace",
    fa: { icon: "fa-code" },
    displayString: "code unindent on backspace",
    changeRequiresRestart: true,
    group: "input",
    description:
      "Automatically go back to the previous line when deleting line leading tab characters. Only works in code languages.",
    commandline: {
      subgroup: {
        options: "fromSchema",
      },
    },
  },

  // sound
  soundVolume: {
    key: "soundVolume",
    fa: { icon: "fa-volume-down" },
    displayString: "sound volume",
    changeRequiresRestart: false,
    group: "sound",
    description: "Change the volume of the sound effects.",
    commandline: {
      subgroup: {
        options: [0.1, 0.5, 1],
        display: (val) =>
          new Map([
            [0.1, "quiet"],
            [0.5, "medium"],
            [1.0, "loud"],
          ]).get(val) ?? "custom...",
      },
      input: {
        inputValueConvert: Number,
      },
    },
  },
  playSoundOnClick: {
    key: "playSoundOnClick",
    optionsMetadata: {
      off: {},
      "1": { displayString: "click" },
      "2": { displayString: "beep" },
      "3": { displayString: "pop" },
      "4": { displayString: "nk creams" },
      "5": { displayString: "typewriter" },
      "6": { displayString: "osu" },
      "7": { displayString: "hitmarker" },
      "8": { displayString: "sine" },
      "9": { displayString: "sawtooth" },
      "10": { displayString: "square" },
      "11": { displayString: "triangle" },
      "12": { displayString: "pentatonic" },
      "13": { displayString: "wholetone" },
      "14": { displayString: "fist fight" },
      "15": { displayString: "rubber keys" },
      "16": { displayString: "fart" },
      "17": { displayString: "akko lavenders" },
      "18": { displayString: "cherrymx black abs" },
      "19": { displayString: "cherrymx black pbt" },
      "20": { displayString: "cherrymx blue abs" },
      "21": { displayString: "cherrymx blue pbt" },
      "22": { displayString: "cherrymx brown pbt" },
      "23": { displayString: "kalih box white" },
      "24": { displayString: "razer green" },
      "25": { displayString: "tealios v2" },
      "26": { displayString: "trust gxt" },
    },
    fa: { icon: "fa-volume-up" },
    displayString: "play sound on click",
    changeRequiresRestart: false,
    group: "sound",
    description: "Plays a short sound when you press a key.",
    commandline: {
      alias: "play",
      subgroup: {
        options: "fromSchema",
      },
    },
  },
  playSoundOnError: {
    key: "playSoundOnError",
    optionsMetadata: {
      off: {},
      "1": { displayString: "damage" },
      "2": { displayString: "triangle" },
      "3": { displayString: "square" },
      "4": { displayString: "missed punch" },
    },
    fa: { icon: "fa-volume-mute" },
    displayString: "play sound on error",
    changeRequiresRestart: false,
    group: "sound",
    description:
      "Plays a short sound if you press an incorrect key or press space too early.",
    commandline: {
      alias: "play",
      subgroup: {
        options: "fromSchema",
      },
    },
  },
  playTimeWarning: {
    key: "playTimeWarning",
    optionsMetadata: {
      off: {},
      "1": { displayString: "1 second" },
      "3": { displayString: "3 seconds" },
      "5": { displayString: "5 seconds" },
      "10": { displayString: "10 seconds" },
    },
    fa: { icon: "fa-exclamation-triangle" },
    displayString: "play time warning",
    changeRequiresRestart: false,
    group: "sound",
    description:
      "Play a short warning sound if you are close to the end of a timed test.",
    commandline: {
      alias: "sound",
      subgroup: {
        options: "fromSchema",
      },
    },
  },

  // caret
  smoothCaret: {
    key: "smoothCaret",
    fa: { icon: "fa-i-cursor" },
    displayString: "smooth caret",
    changeRequiresRestart: false,
    group: "caret",
    description: "The caret will move smoothly between letters and words.",
    commandline: {
      subgroup: {
        options: "fromSchema",
      },
    },
  },
  caretStyle: {
    key: "caretStyle",
    fa: { icon: "fa-i-cursor" },
    displayString: "caret style",
    changeRequiresRestart: false,
    group: "caret",
    description: "Change the style of the caret during the test.",
    optionsMetadata: caretOptionsMetadata,
    commandline: {
      subgroup: {
        options: "fromSchema",
        isVisible: (value) => !["banana", "carrot", "monkey"].includes(value),
      },
    },
  },
  paceCaret: {
    key: "paceCaret",
    fa: { icon: "fa-i-cursor" },
    displayString: "pace caret",
    changeRequiresRestart: false,
    group: "caret",
    description:
      "Displays a second caret that moves at constant speed. The 'average' option averages the speed of last 10 results. The 'tag pb' option takes the highest PB of any active tag. The 'daily' option takes the highest speed of the last 24 hours.",
    optionsMetadata: {
      tagPb: {
        displayString: "tag pb",
      },
      average: {},
      custom: {},
      daily: {},
      last: {},
      off: {},
      pb: {},
    },
    isBlocked: ({ value }) => {
      if (document.readyState === "complete") {
        if ((value === "pb" || value === "tagPb") && !isAuthenticated()) {
          showNoticeNotification(
            `Pace caret "pb" and "tag pb" are unavailable without an account`,
          );
          return true;
        }
      }
      return false;
    },
    commandline: {
      subgroup: {
        options: ["off", "pb", "tagPb", "last", "average", "daily"],
      },
      input: {
        secondKey: "paceCaretCustomSpeed",
        configValue: "custom",
        inputValueConvert: (value) => {
          let newVal = Number(value);
          newVal = getTypingSpeedUnit(getConfig.typingSpeedUnit).toWpm(newVal);
          return newVal;
        },
      },
    },
  },
  paceCaretCustomSpeed: {
    key: "paceCaretCustomSpeed",
    fa: { icon: "fa-i-cursor" },
    displayString: "pace caret custom speed",
    changeRequiresRestart: false,
    group: "caret",
    overrideConfig: ({ currentConfig }) => {
      if (currentConfig.paceCaret !== "custom") {
        return {
          paceCaret: "custom",
        };
      }
      return {};
    },
    // set through the paceCaret command's custom input
    commandline: null,
  },
  paceCaretStyle: {
    key: "paceCaretStyle",
    fa: { icon: "fa-i-cursor" },
    displayString: "pace caret style",
    changeRequiresRestart: false,
    group: "caret",
    description: "Change the style of the pace caret during the test.",
    optionsMetadata: caretOptionsMetadata,
    commandline: {
      subgroup: {
        options: "fromSchema",
        isVisible: (value) => !["banana", "carrot", "monkey"].includes(value),
      },
    },
  },
  repeatedPace: {
    key: "repeatedPace",
    fa: { icon: "fa-i-cursor" },
    displayString: "repeated pace",
    changeRequiresRestart: false,
    group: "caret",
    description:
      "When repeating a test, a pace caret will automatically be enabled for one test with the speed of your previous test. It does not override the pace caret if it's already enabled.",
    commandline: {
      subgroup: {
        options: "fromSchema",
      },
    },
  },

  // appearance
  timerStyle: {
    key: "timerStyle",
    fa: { icon: "fa-chart-pie" },
    displayString: "live progress style",
    changeRequiresRestart: false,
    group: "appearance",
    description:
      'Change the style of the timer/word count during a test. "Flash" styles will briefly show the timer in timed modes every 15 seconds.',
    commandline: {
      subgroup: {
        options: "fromSchema",
      },
      alias: "timer",
    },
  },
  liveSpeedStyle: {
    key: "liveSpeedStyle",
    fa: { icon: "fa-tachometer-alt" },
    displayString: "live speed style",
    changeRequiresRestart: false,
    group: "appearance",
    description:
      "Change the style of the live speed displayed during the test.",
    overrideConfig: ({ value }) => {
      if (value === "text") {
        return {
          monkey: false,
        };
      }
      return {};
    },
    commandline: {
      subgroup: {
        options: "fromSchema",
      },
      alias: "wpm",
    },
  },
  liveAccStyle: {
    key: "liveAccStyle",
    fa: { icon: "fa-tachometer-alt" },
    displayString: "live accuracy style",
    changeRequiresRestart: false,
    group: "appearance",
    description:
      "Change the style of the live accuracy displayed during the test.",
    overrideConfig: ({ value }) => {
      if (value === "text") {
        return {
          monkey: false,
        };
      }
      return {};
    },
    commandline: {
      subgroup: {
        options: "fromSchema",
      },
      alias: "wpm",
    },
  },
  liveBurstStyle: {
    key: "liveBurstStyle",
    fa: { icon: "fa-tachometer-alt" },
    displayString: "live word burst style",
    changeRequiresRestart: false,
    group: "appearance",
    description:
      "Change the style of the live burst speed displayed during the test.",
    commandline: {
      subgroup: {
        options: "fromSchema",
      },
      alias: "wpm",
    },
  },
  timerColor: {
    key: "timerColor",
    fa: { icon: "fa-chart-pie" },
    displayString: "live progress color",
    changeRequiresRestart: false,
    group: "appearance",
    description:
      "Change the color of the progress, live speed, accuracy and burst text.",
    commandline: {
      alias: "timer speed wpm burst acc progress",
      subgroup: {
        options: "fromSchema",
        alias: () => "timer",
      },
    },
  },
  timerOpacity: {
    key: "timerOpacity",
    fa: { icon: "fa-chart-pie" },
    displayString: "live progress opacity",
    changeRequiresRestart: false,
    group: "appearance",
    description:
      "Change the opacity of the progress, live speed, burst and accuracy text.",
    commandline: {
      alias: "timer speed wpm burst acc progress",
      subgroup: {
        options: "fromSchema",
        alias: () => "timer",
      },
    },
  },
  highlightMode: {
    key: "highlightMode",
    fa: { icon: "fa-highlighter" },
    displayString: "highlight mode",
    changeRequiresRestart: false,
    group: "appearance",
    description: "Change what is highlighted during the test.",
    commandline: {
      subgroup: {
        options: "fromSchema",
      },
    },
  },
  typedEffect: {
    key: "typedEffect",
    fa: { icon: "fa-eye" },
    displayString: "typed effect",
    changeRequiresRestart: false,
    group: "appearance",
    description: "Change how typed words are shown.",
    commandline: {
      subgroup: {
        options: "fromSchema",
      },
    },
  },
  tapeMode: {
    key: "tapeMode",
    fa: { icon: "fa-tape" },
    triggerResize: true,
    changeRequiresRestart: false,
    displayString: "tape mode",
    group: "appearance",
    description:
      "Only shows one line which scrolls horizontally. Setting this to 'word' will make it scroll after every word and 'letter' will scroll after every keypress. Works best with smooth line scroll enabled and a monospace font.",
    overrideConfig: ({ value }) => {
      if (value !== "off") {
        return {
          showAllLines: false,
        };
      }
      return {};
    },
    commandline: {
      subgroup: {
        options: "fromSchema",
      },
    },
  },
  tapeMargin: {
    key: "tapeMargin",
    fa: { icon: "fa-tape" },
    displayString: "tape margin",
    triggerResize: true,
    changeRequiresRestart: false,
    group: "appearance",
    description:
      "When in tape mode, set the carets position from the left edge of the typing test as a percentage (for example, 50% centers it).",
    commandline: {
      input: {
        inputValueConvert: Number,
      },
    },
  },
  smoothLineScroll: {
    key: "smoothLineScroll",
    fa: { icon: "fa-align-left" },
    displayString: "smooth line scroll",
    changeRequiresRestart: false,
    group: "appearance",
    description: "When enabled, the line transition will be animated.",
    commandline: {
      subgroup: {
        options: "fromSchema",
      },
    },
  },
  showAllLines: {
    key: "showAllLines",
    fa: { icon: "fa-align-left" },
    changeRequiresRestart: false,
    displayString: "show all lines",
    group: "appearance",
    description:
      "When enabled, the website will show all lines for word, custom and quote mode tests - otherwise the lines will be limited to 3, and will automatically scroll. Using this could cause the timer text and live speed to not be visible.",
    isBlocked: ({ value, currentConfig }) => {
      if (value && currentConfig.tapeMode !== "off") {
        showNoticeNotification("Show all lines doesn't support tape mode.");
        return true;
      }
      return false;
    },
    commandline: {
      subgroup: {
        options: "fromSchema",
      },
    },
  },
  alwaysShowDecimalPlaces: {
    key: "alwaysShowDecimalPlaces",
    fa: {
      icon: "fa-ellipsis-h",
    },
    displayString: "always show decimal places",
    changeRequiresRestart: false,
    group: "appearance",
    description:
      "Always shows decimal places for values on the result page, without the need to hover over the stats.",
    commandline: {
      subgroup: {
        options: "fromSchema",
      },
    },
  },
  typingSpeedUnit: {
    key: "typingSpeedUnit",
    fa: { icon: "fa-tachometer-alt" },
    displayString: "typing speed unit",
    changeRequiresRestart: false,
    group: "appearance",
    description: "Display typing speed in the specified unit.",
    commandline: {
      subgroup: {
        options: "fromSchema",
        isVisible: (val) => val !== "wph",
      },
    },
  },
  startGraphsAtZero: {
    key: "startGraphsAtZero",
    fa: { icon: "fa-chart-line" },
    displayString: "start graphs at zero",
    changeRequiresRestart: false,
    group: "appearance",
    description:
      "Force graph axis to always start at zero, no matter what the data is. Turning this off may exaggerate the value changes.",
    commandline: {
      subgroup: {
        options: "fromSchema",
      },
    },
  },
  maxLineWidth: {
    key: "maxLineWidth",
    fa: { icon: "fa-text-width" },
    changeRequiresRestart: false,
    triggerResize: true,
    displayString: "max line width",
    group: "appearance",
    description:
      "Change the maximum width of the typing test, measured in characters. Setting this to 0 will align the words to the edges of the content area.",
    commandline: {
      input: {
        alias: "page",
        inputValueConvert: Number,
      },
    },
  },
  fontSize: {
    key: "fontSize",
    fa: { icon: "fa-font" },
    changeRequiresRestart: false,
    triggerResize: true,
    displayString: "font size",
    group: "appearance",
    description: "Change the font size of the test words.",
    commandline: {
      input: {
        inputValueConvert: Number,
      },
    },
  },
  fontFamily: {
    key: "fontFamily",
    fa: { icon: "fa-font" },
    displayString: "font family",
    changeRequiresRestart: false,
    group: "appearance",
    description:
      "Change the font family used by the website. Using a local font will override your choice. ",
    optionsMetadata: {
      Comic_Sans_MS: {
        displayString: "Helvetica",
      },
    },
    commandline: {
      subgroup: {
        options: typedKeys(Fonts).sort((a, b) =>
          (Fonts[a]?.display ?? a.replace(/_/g, " ")).localeCompare(
            Fonts[b]?.display ?? b.replace(/_/g, " "),
          ),
        ),
        display: (name) =>
          Fonts[name as KnownFontName]?.display ?? name.replaceAll(/_/g, " "),
        customData: (name) => {
          const fontConfig = Fonts[name as KnownFontName];
          if (fontConfig === undefined) return {};
          return {
            name: name.replaceAll(/_/g, " "),
            isSystem: fontConfig.systemFont === true,
            display: fontConfig.display,
          } as Record<string, string | boolean>;
        },
      },
    },
  },
  keymapMode: {
    key: "keymapMode",
    fa: { icon: "fa-keyboard" },
    displayString: "keymap mode",
    changeRequiresRestart: false,
    group: "appearance",
    description:
      "Displays your current layout while taking a test. React flashes what you pressed, Live highlights keys while you hold them down and Next shows what you need to press next.",
    commandline: {
      alias: "keyboard",
      subgroup: {
        options: "fromSchema",
        alias: (val) => (val === "react" ? "flash" : ""),
      },
    },
  },
  keymapLayout: {
    key: "keymapLayout",
    fa: { icon: "fa-keyboard" },
    displayString: "keymap layout",
    changeRequiresRestart: false,
    group: "appearance",
    description: "Controls which layout is displayed on the keymap.",
    overrideConfig: ({ currentConfig }) =>
      currentConfig.keymapMode === "off" ? { keymapMode: "static" } : {},
    commandline: {
      alias: "keyboard",
      subgroup: {
        options: "fromSchema",
        alias: (val) => (val === "overrideSync" ? "default" : ""),
        display: (layout) =>
          layout === "overrideSync"
            ? "emulator sync"
            : layout.replace(/_/g, " "),
      },
    },
  },
  keymapStyle: {
    key: "keymapStyle",
    fa: { icon: "fa-keyboard" },
    displayString: "keymap style",
    changeRequiresRestart: false,
    group: "appearance",
    overrideConfig: ({ currentConfig }) =>
      currentConfig.keymapMode === "off" ? { keymapMode: "static" } : {},
    commandline: {
      subgroup: {
        options: "fromSchema",
      },
      alias: "keyboard",
    },
  },
  keymapLegendStyle: {
    key: "keymapLegendStyle",
    fa: { icon: "fa-keyboard" },
    displayString: "keymap legend style",
    changeRequiresRestart: false,
    group: "appearance",
    overrideConfig: ({ currentConfig }) =>
      currentConfig.keymapMode === "off" ? { keymapMode: "static" } : {},
    commandline: {
      subgroup: {
        options: "fromSchema",
      },
      alias: "keyboard",
    },
  },
  keymapKeys: {
    key: "keymapKeys",
    fa: { icon: "fa-keyboard" },
    displayString: "keymap keys",
    changeRequiresRestart: false,
    group: "appearance",
    overrideConfig: ({ currentConfig }) =>
      currentConfig.keymapMode === "off" ? { keymapMode: "static" } : {},
    commandline: {
      subgroup: {
        options: "fromSchema",
      },
      alias: "keyboard",
    },
  },
  keymapSize: {
    key: "keymapSize",
    fa: { icon: "fa-keyboard" },
    triggerResize: true,
    changeRequiresRestart: false,
    displayString: "keymap size",
    group: "appearance",
    description: "Change the size of the keymap.",
    overrideValue: ({ value }) => {
      if (value < 0.5) value = 0.5;
      if (value > 3.5) value = 3.5;
      return roundTo1(value);
    },
    overrideConfig: ({ currentConfig }) =>
      currentConfig.keymapMode === "off" ? { keymapMode: "static" } : {},
    commandline: {
      input: {
        alias: "keyboard",
        inputValueConvert: Number,
      },
    },
  },

  // theme
  flipTestColors: {
    key: "flipTestColors",
    fa: { icon: "fa-adjust" },
    displayString: "flip test colors",
    changeRequiresRestart: false,
    group: "theme",
    description:
      "By default, typed text is brighter than the future text. When enabled, the colors will be flipped and the future text will be brighter than the already typed text.",
    commandline: {
      subgroup: {
        options: "fromSchema",
      },
    },
  },
  colorfulMode: {
    key: "colorfulMode",
    fa: { icon: "fa-fill-drip" },
    displayString: "colorful mode",
    changeRequiresRestart: false,
    group: "theme",
    description:
      "When enabled, the test words will use the main color, instead of the text color, making the website more colorful.",
    commandline: {
      subgroup: {
        options: "fromSchema",
      },
    },
  },
  customBackground: {
    key: "customBackground",
    fa: { icon: "fa-link" },
    displayString: "custom background",
    changeRequiresRestart: false,
    group: "theme",
    overrideValue: ({ value }) => {
      return value.trim();
    },
    description:
      "Set an image url or local image to be a custom background image. Local image always take priority over the image url. Cover fits the image to cover the screen. Contain fits the image to be fully visible. Max fits the image corner to corner.",
    commandline: {
      input: {},
    },
  },
  customBackgroundSize: {
    key: "customBackgroundSize",
    fa: { icon: "fa-image" },
    displayString: "custom background size",
    changeRequiresRestart: false,
    group: "theme",
    description:
      "Set an image url or local image to be a custom background image. Cover fits the image to cover the screen. Contain fits the image to be fully visible. Max fits the image corner to corner.",
    commandline: {
      subgroup: {
        options: "fromSchema",
      },
    },
  },
  customBackgroundFilter: {
    key: "customBackgroundFilter",
    fa: { icon: "fa-image" },
    displayString: "custom background filter",
    changeRequiresRestart: false,
    group: "theme",
    description: "Apply various effects to the custom background.",
    // hand-built list (background-filter): it has 4 nested inputs
    commandline: null,
  },
  autoSwitchTheme: {
    key: "autoSwitchTheme",
    fa: { icon: "fa-palette" },
    displayString: "auto switch theme",
    changeRequiresRestart: false,
    group: "theme",
    description:
      "Enabling this will automatically switch the theme between light and dark depending on the system theme.",
    // set on the settings page
    commandline: null,
  },
  themeLight: {
    key: "themeLight",
    fa: { icon: "fa-palette" },
    displayString: "theme light",
    changeRequiresRestart: false,
    group: "theme",
    // set on the settings page
    commandline: null,
  },
  themeDark: {
    key: "themeDark",
    fa: { icon: "fa-palette" },
    displayString: "theme dark",
    changeRequiresRestart: false,
    group: "theme",
    // set on the settings page
    commandline: null,
  },
  randomTheme: {
    key: "randomTheme",
    fa: { icon: "fa-palette" },
    changeRequiresRestart: false,
    displayString: "random theme",
    group: "theme",
    description:
      "After completing a test, the theme will be set to a random one. The random themes are not saved to your config. If set to 'favorite' only favorite themes will be randomized. If set to 'light' or 'dark', only presets with light or dark background colors will be randomized, respectively. If set to 'auto' dark or light themes are used, depending on your system theme. If set to 'custom', custom themes will be randomized.",
    optionsMetadata: {
      fav: {
        displayString: "favorite",
      },
      auto: {},
      custom: {},
      dark: {},
      light: {},
      off: {},
      on: {},
    },
    isBlocked: ({ value }) => {
      if (value === "custom") {
        if (!isAuthenticated()) {
          showNoticeNotification(
            "Random theme 'custom' is unavailable without an account",
          );
          return true;
        }
        if (getCustomThemes().length === 0) {
          showNoticeNotification(
            "Random theme 'custom' requires at least one custom theme to be saved",
          );
          return true;
        }
      }
      return false;
    },
    commandline: {
      subgroup: {
        options: "fromSchema",
        isAvailable: (value) =>
          value === "custom" ? isAuthenticated : undefined,
      },
    },
  },
  favThemes: {
    key: "favThemes",
    fa: { icon: "fa-palette" },
    displayString: "favorite themes",
    changeRequiresRestart: false,
    group: "theme",
    // set through the add/remove favorite theme commands
    commandline: null,
  },
  theme: {
    key: "theme",
    fa: { icon: "fa-palette" },
    changeRequiresRestart: false,
    group: "theme",
    description:
      "Completely change the look and feel of the website by picking one of the presets, or by creating your own completely custom theme.",
    overrideConfig: ({ value, currentConfig }) => {
      // re-picking changes nothing, so the theme controller can't react to it
      if (value === currentConfig.theme) setRandomTheme(null);
      // turning the custom theme off disables auto switch itself, so the
      // notice isn't shown twice
      if (currentConfig.customTheme) return { customTheme: false };
      return disableAutoSwitchTheme(currentConfig);
    },
    // hand-built list (themes): sorted by color and affected by config.favThemes
    commandline: null,
  },
  customTheme: {
    key: "customTheme",
    fa: { icon: "fa-palette" },
    displayString: "custom theme",
    changeRequiresRestart: false,
    group: "theme",
    overrideConfig: ({ value, currentConfig }) => {
      if (value !== currentConfig.customTheme) {
        return disableAutoSwitchTheme(currentConfig);
      }
      // re-picking changes nothing, so the theme controller can't react to it
      setRandomTheme(null);
      return {};
    },
    commandline: {
      subgroup: {
        options: "fromSchema",
      },
    },
  },
  customThemeColors: {
    key: "customThemeColors",
    fa: { icon: "fa-palette" },
    displayString: "custom theme colors",
    changeRequiresRestart: false,
    group: "theme",
    overrideConfig: ({ currentConfig }) =>
      disableAutoSwitchTheme(currentConfig),
    overrideValue: ({ value }) => {
      const allColorsThesame = value.every((color) => color === value[0]);
      if (allColorsThesame) {
        return getDefaultConfig().customThemeColors;
      } else {
        return value;
      }
    },
    // set through the custom themes list and theme settings
    commandline: null,
  },

  // hide elements
  showKeyTips: {
    key: "showKeyTips",
    fa: { icon: "fa-question" },
    displayString: "show key tips",
    changeRequiresRestart: false,
    group: "hideElements",
    description: "Shows the keybind tips at the bottom of the page.",
    optionsMetadata: {
      true: { displayString: "show" },
      false: { displayString: "hide" },
    },
    commandline: {
      subgroup: {
        options: "fromSchema",
      },
    },
  },
  showOutOfFocusWarning: {
    key: "showOutOfFocusWarning",
    fa: { icon: "fa-exclamation" },
    displayString: "show out of focus warning",
    changeRequiresRestart: false,
    group: "hideElements",
    description:
      "Shows an out of focus reminder after 1 second of being 'out of focus' (not being able to type).",
    optionsMetadata: {
      true: { displayString: "show" },
      false: { displayString: "hide" },
    },
    commandline: {
      subgroup: {
        options: "fromSchema",
      },
    },
  },
  capsLockWarning: {
    key: "capsLockWarning",
    fa: { icon: "fa-exclamation-triangle" },
    displayString: "caps lock warning",
    changeRequiresRestart: false,
    group: "hideElements",
    description: "Displays a warning when caps lock is on.",
    optionsMetadata: {
      true: { displayString: "show" },
      false: { displayString: "hide" },
    },
    commandline: {
      subgroup: {
        options: "fromSchema",
      },
    },
  },
  showAverage: {
    key: "showAverage",
    fa: { icon: "fa-chart-bar" },
    displayString: "show average",
    changeRequiresRestart: false,
    group: "hideElements",
    description:
      "Displays your average speed and/or accuracy over the last 10 tests.",
    commandline: {
      subgroup: {
        options: "fromSchema",
      },
    },
  },
  showPb: {
    key: "showPb",
    fa: { icon: "fa-crown" },
    displayString: "show personal best",
    changeRequiresRestart: false,
    group: "hideElements",
    commandline: {
      subgroup: {
        options: "fromSchema",
      },
      alias: "pb",
    },
  },

  // other (hidden)
  accountChart: {
    key: "accountChart",
    fa: { icon: "fa-chart-line" },
    displayString: "account chart",
    changeRequiresRestart: false,
    group: "hidden",
    overrideValue: ({ value, currentValue }) => {
      // if both speed and accuracy are off, set opposite to on
      // i dedicate this fix to AshesOfAFallen and our 2 collective brain cells
      if (value[0] === "off" && value[1] === "off") {
        const changedIndex = value[0] === currentValue[0] ? 0 : 1;
        value[changedIndex] = "on";
      }
      return value;
    },
    // set on the account page
    commandline: null,
  },
  monkey: {
    key: "monkey",
    fa: { icon: "fa-egg" },
    displayString: "monkey",
    changeRequiresRestart: false,
    group: "hidden",
    overrideConfig: ({ value, currentConfig }) => {
      if (value) {
        return {
          liveSpeedStyle:
            currentConfig.liveSpeedStyle === "text"
              ? "mini"
              : currentConfig.liveSpeedStyle,
          liveAccStyle:
            currentConfig.liveAccStyle === "text"
              ? "mini"
              : currentConfig.liveAccStyle,
        };
      }
      return {};
    },
    commandline: {
      subgroup: {
        options: "fromSchema",
      },
    },
  },
  monkeyPowerLevel: {
    key: "monkeyPowerLevel",
    fa: { icon: "fa-egg" },
    displayString: "monkey power level",
    optionsMetadata: {
      off: {},
      "1": { displayString: "mellow" },
      "2": { displayString: "high" },
      "3": { displayString: "ultra" },
      "4": { displayString: "over 9000" },
    },
    changeRequiresRestart: false,
    group: "hidden",
    commandline: {
      alias: "powermode",
      isVisible: false,
      subgroup: {
        options: "fromSchema",
      },
    },
  },

  // ads
  ads: {
    key: "ads",
    fa: { icon: "fa-ad" },
    changeRequiresRestart: false,
    description: `You can disable or enable ads at any time. "Result & tribe lobby" will show one ad on the result page and one in the tribe lobby, "on" will add floating vertical banners, and "sellout" will add multiple ads on every page.`,
    group: "ads",
    optionsMetadata: {
      off: {},
      result: { displayString: "result & tribe lobby" },
      on: {},
      sellout: {},
    },
    // dev: the slots show as placeholders, the ads integration loads no ad
    // scripts
    afterSet: ({ nosave }) => {
      if (!nosave && !isDevEnvironment()) {
        reloadAfter(3);
        showNoticeNotification("Ad settings changed. Refreshing...");
      }
    },
    commandline: {
      subgroup: {
        options: "fromSchema",
      },
    },
  },
} satisfies ConfigMetadataObject;

export const configMetadata: ConfigMetadataObject = configMetadataEntries;

/** The literal metadata entries, eg. to pick the keys with a flag set. */
export type ConfigMetadataEntries = typeof configMetadataEntries;

/** Whether changing `key` restarts the test, given `config`. */
export function changeRequiresRestart(
  key: keyof ConfigSchemas.Config,
  config: DeepReadonly<ConfigSchemas.Config>,
): boolean {
  const requires = configMetadata[key].changeRequiresRestart;
  return typeof requires === "function" ? requires(config) : requires;
}

/**
 * Config keys that have a generated commandline command
 */
export type CommandlineConfigKey = {
  [
    K in keyof typeof configMetadataEntries
  ]: (typeof configMetadataEntries)[K]["commandline"] extends null ? never : K;
}[keyof typeof configMetadataEntries];

// typed accessor for a single option's metadata, avoiding per-callsite casts
export function getOptionMetadata<K extends keyof ConfigSchemas.Config>(
  key: K,
  option: ConfigSchemas.Config[K],
): OptionMetadata | undefined {
  return (
    configMetadata[key] as {
      optionsMetadata?: Record<string, OptionMetadata> | undefined;
    }
  ).optionsMetadata?.[String(option)];
}

// the selectable options for a config key, excluding those marked visible:false
export function getVisibleOptions<K extends keyof ConfigSchemas.Config>(
  key: K,
): ConfigSchemas.Config[K][] | undefined {
  return getOptions(ConfigSchemas.ConfigSchema.shape[key])?.filter(
    (option) =>
      getOptionMetadata(key, option as ConfigSchemas.Config[K])?.visible !==
      false,
  ) as ConfigSchemas.Config[K][] | undefined;
}

// the label shown for a single option (and used to match it while searching)
export function getOptionLabel<K extends keyof ConfigSchemas.Config>(
  key: K,
  option: ConfigSchemas.Config[K],
): string {
  return optionLabel(getOptionMetadata(key, option), option);
}

// the label for an option given its metadata (settings and the commandline share it)
export function optionLabel(
  optionMeta: OptionMetadata | undefined,
  option: unknown,
): string {
  if (optionMeta?.displayString !== undefined) return optionMeta.displayString;
  if (option === true) return "on";
  if (option === false) return "off";
  return String(option).replace(/_/g, " ");
}

// all of a setting's visible option labels joined, so search can match on them
// oxlint-disable-next-line no-unnecessary-type-parameters -- keeps key and its metadata types correlated
export function getOptionSearchKeywords<K extends keyof ConfigSchemas.Config>(
  key: K,
): string {
  return (getVisibleOptions(key) ?? [])
    .map((option) => getOptionLabel(key, option))
    .join(" ");
}
