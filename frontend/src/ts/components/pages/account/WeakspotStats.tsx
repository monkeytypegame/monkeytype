import { Language } from "@monkeytype/schemas/languages";
import { createMemo, createSignal, For, JSXElement, Show } from "solid-js";

import { getConfig } from "../../../config/store";
import { getUserData } from "../../../queries/user";
import { rankWeakLetters } from "../../../test/weak-spot";
import { Button } from "../../common/Button";
import { Keymap } from "../../common/keymap/Keymap";
import { getKeymapLookFromConfig } from "../test/keymap-look";

const shownLetters = 10;

/** The signed in user's weakest letters, per language, from their account data. */
export function WeakspotStats(): JSXElement {
  const savedLanguages = createMemo(
    (): Language[] =>
      Object.keys(getUserData()?.weakspot ?? {}).sort() as Language[],
  );
  const [picked, setPicked] = createSignal<Language | undefined>();

  // the picked language, else the current one, else the first saved one
  const language = (): Language | undefined => {
    const languages = savedLanguages();
    const pick = picked();
    if (pick !== undefined && languages.includes(pick)) return pick;
    if (languages.includes(getConfig.language)) return getConfig.language;
    return languages[0];
  };

  const letters = createMemo(() => {
    const lang = language();
    if (lang === undefined) return [];
    return rankWeakLetters(getUserData()?.weakspot?.[lang] ?? [], shownLetters);
  });

  const highlights = createMemo(
    (): ReadonlySet<string> => new Set(letters().map((it) => it.char)),
  );

  return (
    <div class="grid gap-4" data-ui-element="weakspotStats">
      <div class="text-sub">weak letters</div>
      <Show
        when={letters().length > 0}
        fallback={
          <div class="text-sub">
            Not enough data yet. Complete a few tests to see your weakest
            letters.
          </div>
        }
      >
        <Show when={savedLanguages().length > 1}>
          <div class="flex flex-wrap gap-2">
            <For each={savedLanguages()}>
              {(lang) => (
                <Button
                  variant="button"
                  class="px-3 py-1"
                  text={lang.replace(/_/g, " ")}
                  active={language() === lang}
                  onClick={() => setPicked(lang)}
                />
              )}
            </For>
          </div>
        </Show>
        <div class="grid grid-cols-2 gap-4 md:grid-cols-5">
          <For each={letters()}>
            {(letter, i) => (
              <div class="grid gap-1 rounded bg-sub-alt p-3">
                <div class="text-xs text-sub">#{i() + 1}</div>
                <div class="text-3xl text-text">{letter.char}</div>
                <div class="text-xs text-sub">
                  {letter.average}ms · {letter.count} samples
                </div>
              </div>
            )}
          </For>
        </div>
        <Show when={getKeymapLookFromConfig()}>
          {(look) => <Keymap {...look()} legendHighlights={highlights()} />}
        </Show>
      </Show>
    </div>
  );
}
