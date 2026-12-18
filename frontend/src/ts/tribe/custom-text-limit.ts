import { CustomTextSettings } from "@monkeytype/schemas/results";

// the tribe server refuses a room config over these (its
// src/schemas/config.ts): change both together. Entries are words, or
// sections with the pipe delimiter
export const MAX_CUSTOM_TEXT_ENTRIES = 1000;
export const MAX_CUSTOM_TEXT_CHARACTERS = 5000;

/**
 * The custom text cut to what the tribe server accepts: its first
 * MAX_CUSTOM_TEXT_ENTRIES entries, then as many as fit in
 * MAX_CUSTOM_TEXT_CHARACTERS (the last one cut short if it doesn't fit).
 */
export function limitCustomText(settings: CustomTextSettings): {
  settings: CustomTextSettings;
  trimmed: boolean;
} {
  const text: string[] = [];
  let characters = 0;
  for (const entry of settings.text.slice(0, MAX_CUSTOM_TEXT_ENTRIES)) {
    const room = MAX_CUSTOM_TEXT_CHARACTERS - characters;
    if (room <= 0) break;
    const kept = entry.slice(0, room);
    text.push(kept);
    characters += kept.length;
  }
  const trimmed =
    text.length !== settings.text.length ||
    text.at(-1) !== settings.text.at(-1);
  return { settings: trimmed ? { ...settings, text } : settings, trimmed };
}
