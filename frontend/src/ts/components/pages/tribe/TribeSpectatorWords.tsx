import { createEffect, JSXElement, on } from "solid-js";

import { getConfig } from "../../../config/store";
import { getSpectatorFunboxes } from "../../../states/test";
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
  const flipTransform = (): string | undefined => {
    const funboxes = getSpectatorFunboxes();
    if (funboxes.includes("upside_down")) return "scaleX(-1) scaleY(-1)";
    if (funboxes.includes("mirror")) return "scaleX(-1)";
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
