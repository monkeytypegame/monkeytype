import { createEffect, JSXElement, on } from "solid-js";

import { getConfig } from "../../../config/store";
import { getAppliedFunboxes, getSpectatorFunboxes } from "../../../states/test";
import { getTestSettings } from "../../../test/engine/test-settings";
import {
  areSpectatorWordsReady,
  followWord,
  spectatorWordsRender,
} from "../../../tribe/spectator-words";
import { getRaceLeaderWordIndex } from "../../../tribe/tribe-positions";
import { Words } from "../test/Words";

/**
 * A lobby spectator's view of the race: its words, wrapping as the furthest
 * player still typing goes, with every player's tribe caret. Nobody has the
 * main caret.
 */
export function TribeSpectatorWords(props: { class?: string }): JSXElement {
  createEffect(
    on([getRaceLeaderWordIndex, areSpectatorWordsReady], ([index, ready]) => {
      if (index !== undefined && ready) followWord(index);
    }),
  );

  const settings = getTestSettings;
  // on the test page (the result screen) the funbox flips the page already
  const flipTransform = (): string | undefined => {
    const applied = new Set(getAppliedFunboxes());
    const funboxes = new Set(
      getSpectatorFunboxes().filter((fb) => !applied.has(fb)),
    );
    if (funboxes.has("upside_down")) return "scaleX(-1) scaleY(-1)";
    if (funboxes.has("mirror")) return "scaleX(-1)";
    return undefined;
  };
  return (
    // the test page sets the font size on its typing test
    <div
      data-ui-element="tribeSpectatorWords"
      class={props.class}
      style={{
        "font-size": `${getConfig.fontSize}rem`,
        // these funboxes flip the test page's main: here only the words
        transform: flipTransform(),
      }}
    >
      <Words
        render={spectatorWordsRender}
        // the main caret is the followed player's: none, all are tribe carets
        focused={false}
        timed={
          settings().mode === "time" ||
          (settings().mode === "custom" &&
            (settings().customText.limit.mode === "time" ||
              settings().customText.limit.value === 0))
        }
        resizeWrapperOnLineJump={settings().mode === "custom"}
      />
    </div>
  );
}
