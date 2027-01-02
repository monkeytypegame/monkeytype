import { For, JSXElement, Show } from "solid-js";

import { isAuthenticated } from "../../../../auth/state";
import { getConfig } from "../../../../config/store";
import { getIsScreenshotting } from "../../../../states/core";
import { toggleFunbox } from "../../../../test/engine/funbox/funbox";
import { restartTest } from "../../../../test/test-logic";
import { getWeakestLetters, WeakLetter } from "../../../../test/weak-spot";
import { Button } from "../../../common/Button";
import { Fa } from "../../../common/Fa";

const shownLetters = 5;
// below this many letters there is not enough data to be useful
const minLetters = 3;
// an average this high means the letter is mistyped often
const errorThresholdMs = 5000;

function formatMs(ms: number): string {
  return ms >= 10000 ? `${(ms / 1000).toFixed(1)}s` : `${ms}ms`;
}

function Trend(props: { change: number | null }): JSXElement {
  return (
    <Show when={props.change !== null && props.change !== 0}>
      <span
        class={(props.change ?? 0) > 0 ? "text-main" : "text-error"}
        aria-label={(props.change ?? 0) > 0 ? "faster" : "slower"}
      >
        <Fa icon={(props.change ?? 0) > 0 ? "fa-arrow-down" : "fa-arrow-up"} />
      </span>
    </Show>
  );
}

/**
 * The slowest letters in this test's language. Read once when the result
 * shows: the scores do not change until the next test.
 */
export function ResultWeakLetters(): JSXElement {
  const letters: WeakLetter[] = getWeakestLetters(shownLetters);

  return (
    <Show when={letters.length >= minLetters && !getIsScreenshotting()}>
      <div class="mb-4 grid justify-center gap-2 text-center">
        <div class="text-sub">
          weak letters
          <span class="ml-2 text-[0.75em]">
            {isAuthenticated() ? "(saved to your account)" : "(this session)"}
          </span>
        </div>
        <div class="flex flex-wrap justify-center gap-2">
          <For each={letters}>
            {(letter) => (
              <div class="grid min-w-16 gap-1 rounded bg-sub-alt px-3 py-2">
                <div class="text-[1.5em] text-text">{letter.char}</div>
                <div class="flex items-center justify-center gap-1 text-[0.75em] text-sub">
                  <Show when={letter.average >= errorThresholdMs}>
                    <span class="text-error" aria-label="often mistyped">
                      <Fa icon="fa-times" />
                    </span>
                  </Show>
                  {formatMs(letter.average)}
                  <Trend change={letter.change} />
                </div>
              </div>
            )}
          </For>
        </div>
        <Show when={!getConfig.funbox.includes("weakspot")}>
          <Button
            variant="text"
            class="mx-auto"
            text="practise these"
            fa={{ icon: "fa-bullseye" }}
            onClick={() => {
              toggleFunbox("weakspot");
              void restartTest();
            }}
          />
        </Show>
      </div>
    </Show>
  );
}
