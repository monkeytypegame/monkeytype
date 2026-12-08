import { CustomTextMode } from "@monkeytype/schemas/util";
import { LocalStorageWithSchema } from "../../utils/local-storage-with-schema";
import { isObject } from "../../utils/misc";
import { z } from "zod";
import { batch } from "solid-js";
import { createStore, reconcile, unwrap } from "solid-js/store";
import { createTrigger } from "../../hooks/createTrigger";
import { createLocalStorageSignal } from "../../hooks/createLocalStorageSignal";
import {
  CustomTextSettings,
  CustomTextSettingsSchema,
} from "@monkeytype/schemas/results";

const CustomTextObjectSchema = z.record(
  z.string(),
  z.object({
    text: z.string(),
    progress: z.number().optional(),
    isPipeDelimiter: z.boolean().optional().default(false),
  }),
);
type CustomTextObject = z.input<typeof CustomTextObjectSchema>;

function migrateCustomText(
  value: Record<string, unknown> | unknown[],
): CustomTextObject {
  if (!isObject(value)) {
    return {};
  }
  const migrated: CustomTextObject = {};
  for (const [name, entry] of Object.entries(value)) {
    if (typeof entry === "string") {
      migrated[name] = { text: entry, isPipeDelimiter: false };
    } else if (isObject(entry) && typeof entry["text"] === "string") {
      const item: CustomTextObject[string] = {
        text: entry["text"],
        isPipeDelimiter: entry["isPipeDelimiter"] === true,
      };
      if (typeof entry["progress"] === "number") {
        item.progress = entry["progress"];
      }
      migrated[name] = item;
    }
  }
  return migrated;
}

// the saved texts; not synced across tabs (a text saved in another tab shows
// after a reload)
const [getShortTexts, setShortTexts] = createLocalStorageSignal({
  key: "customText",
  schema: CustomTextObjectSchema,
  fallback: {},
  migrate: migrateCustomText,
  syncAcrossTabs: false,
});
const [getLongTexts, setLongTexts] = createLocalStorageSignal({
  key: "customTextLong",
  schema: CustomTextObjectSchema,
  fallback: {},
  migrate: migrateCustomText,
  syncAcrossTabs: false,
});

/** The saved texts. Reactive. */
function savedTexts(long: boolean): CustomTextObject {
  return long ? getLongTexts() : getShortTexts();
}

function setSavedTexts(long: boolean, data: CustomTextObject): boolean {
  return long ? setLongTexts(data) : setShortTexts(data);
}

export type CustomTextLimit = z.infer<typeof CustomTextSettingsSchema>["limit"];

const defaultCustomTextSettings: CustomTextSettings = {
  text: ["The", "quick", "brown", "fox", "jumps", "over", "the", "lazy", "dog"],
  mode: "repeat",
  limit: { value: 9, mode: "word" },
  pipeDelimiter: false,
};

const customTextSettings = new LocalStorageWithSchema({
  key: "customTextSettings",
  schema: CustomTextSettingsSchema,
  fallback: defaultCustomTextSettings,
  migrate: (oldData, _zodIssues) => {
    const fallback = structuredClone(defaultCustomTextSettings);

    if (typeof oldData !== "object" || oldData === null) {
      return fallback;
    }
    const migratedData = fallback;
    if (
      "text" in oldData &&
      z.array(z.string()).safeParse(migratedData.text).success
    ) {
      migratedData.text = oldData["text"] as string[];
    }
    return migratedData;
  },
});

export type SavedCustomText = { name: string; isLong: boolean };

export type CustomTextUpdate = {
  text?: string[];
  mode?: CustomTextMode;
  limit?: Partial<CustomTextLimit>;
  pipeDelimiter?: boolean;
  /** The saved text this is. A write with a text and none clears it. */
  savedCustomText?: SavedCustomText;
};

const [current, setCurrent] = createStore<{
  settings: CustomTextSettings;
  savedCustomText: SavedCustomText | undefined;
}>({
  settings: customTextSettings.get(),
  savedCustomText: undefined,
});

const [trackChange, triggerChange] = createTrigger();

/** The custom text the next test is generated with. Reactive. */
export function getCustomTextSettings(): Readonly<CustomTextSettings> {
  return current.settings;
}

/** The saved text the custom text is, if any. Reactive. */
export function getSavedCustomText(): Readonly<SavedCustomText> | undefined {
  return current.savedCustomText;
}

/**
 * Tracks every settings write that should restart the test (the restart
 * effect watches it), changed or not.
 */
export const trackCustomTextChange = trackChange;

/**
 * Writes the custom text in one go. The limit takes the fields given; a text
 * or mode without a limit value sets it to the text's length, and the limit
 * mode stays unless given. `restart: false`: a write that mustn't restart the
 * test (long text progress, on the result screen).
 */
export function setCustomTextSettings(
  update: CustomTextUpdate,
  options: { restart?: boolean } = {},
): void {
  const { text: newText, mode, pipeDelimiter, limit, savedCustomText } = update;
  const writesSettings =
    newText !== undefined ||
    mode !== undefined ||
    pipeDelimiter !== undefined ||
    limit !== undefined;
  const writesSavedCustomText =
    newText !== undefined || "savedCustomText" in update;

  batch(() => {
    if (writesSettings) {
      const before = unwrap(current.settings);
      const text = newText ?? before.text;
      const resetsValue = newText !== undefined || mode !== undefined;
      const settings: CustomTextSettings = {
        text,
        mode: mode ?? before.mode,
        pipeDelimiter: pipeDelimiter ?? before.pipeDelimiter,
        limit: {
          mode: limit?.mode ?? before.limit.mode,
          value:
            limit?.value ?? (resetsValue ? text.length : before.limit.value),
        },
      };
      customTextSettings.set(settings);
      setCurrent("settings", reconcile(structuredClone(settings)));
      if (options.restart ?? true) triggerChange();
    }
    // a copy: it may be another store's
    if (writesSavedCustomText) {
      setCurrent("savedCustomText", savedCustomText && { ...savedCustomText });
    }
  });
}

export function getCustomText(name: string, long = false): string[] {
  const customText = savedTexts(long)[name];
  if (customText === undefined) {
    throw new Error(`Custom text ${name} not found`);
  }
  return customText.text.split(customText.isPipeDelimiter ? "|" : / +/);
}

export function getCustomTextIsPipeDelimiter(
  name: string,
  long = false,
): boolean {
  const customText = savedTexts(long)[name];
  if (customText === undefined) {
    throw new Error(`Custom text ${name} not found`);
  }
  return customText.isPipeDelimiter ?? false;
}

export function setCustomText(
  name: string,
  text: string | string[],
  long = false,
  isPipeDelimiter = false,
): boolean {
  const textString =
    typeof text === "string" ? text : text.join(isPipeDelimiter ? "|" : " ");

  return setSavedTexts(long, {
    ...savedTexts(long),
    [name]: long
      ? { text: textString, progress: 0, isPipeDelimiter }
      : { text: textString, isPipeDelimiter },
  });
}

export function deleteCustomText(name: string, long: boolean): void {
  const { [name]: _deleted, ...rest } = savedTexts(long);
  // the custom text is no longer that saved text
  if (
    current.savedCustomText?.name === name &&
    current.savedCustomText.isLong === long
  ) {
    setCurrent("savedCustomText", undefined);
  }

  setSavedTexts(long, rest);
}

export function getCustomTextLongProgress(name: string): number {
  const customText = getLongTexts()[name];
  if (customText === undefined) throw new Error("Custom text not found");

  return customText.progress ?? 0;
}

export function setCustomTextLongProgress(
  name: string,
  progress: number,
): void {
  const customText = getLongTexts()[name];
  if (customText === undefined) throw new Error("Custom text not found");

  setLongTexts({ ...getLongTexts(), [name]: { ...customText, progress } });
}

export function getCustomTextNames(long = false): string[] {
  return Object.keys(savedTexts(long));
}
