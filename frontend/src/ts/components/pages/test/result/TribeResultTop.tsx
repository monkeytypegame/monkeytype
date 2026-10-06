import { JSXElement } from "solid-js";

import { getShowResult } from "../../../../states/result";
import { isInARoom } from "../../../../states/tribe";
import { cn } from "../../../../utils/cn";

/**
 * Tribe parts of the result screen (this and TribeResultBottom) are rendered
 * outside of `TestResult`, which is remounted for every result, because their
 * contents are still filled imperatively by the tribe modules, often before
 * the result is shown.
 */
export function TribeResultTop(): JSXElement {
  return (
    <div
      class={cn(
        "content-grid full-width",
        !(getShowResult() && isInARoom()) && "hidden",
      )}
    >
      <div id="tribeResults" class="hidden">
        <table>
          <thead>
            <tr>
              <td></td>
              <td>
                position
                <br />
                <span>points</span>
              </td>
              <td></td>
              <td>
                wpm
                <br />
                <span>accuracy</span>
              </td>
              <td>
                raw
                <br />
                <span>consistency</span>
              </td>
              <td>
                characters
                <br />
                <span>other</span>
              </td>
              <td></td>
            </tr>
          </thead>
          <tbody></tbody>
        </table>
        <div class="timer invisible">timer</div>
      </div>
    </div>
  );
}
