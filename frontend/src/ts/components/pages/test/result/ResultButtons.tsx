import { createKeyHold } from "@tanstack/solid-hotkeys";
import { JSXElement, Show } from "solid-js";

import { getConfig } from "../../../../config/store";
import { navigate } from "../../../../router/navigate";
import { getIsScreenshotting } from "../../../../states/core";
import { showEventLogInViewer } from "../../../../states/event-log-viewer";
import { showModal } from "../../../../states/modals";
import { showNoticeNotification } from "../../../../states/notifications";
import {
  getRoom,
  isInARoom,
  isLeader,
  isMatchInProgress,
  isMatchmakingPractice,
  isMatchmakingRoom,
} from "../../../../states/tribe";
import { getResultData } from "../../../../test/engine/state";
import {
  captureAndCopyToClipboard,
  captureAndDownload,
} from "../../../../test/screenshot";
import { repeatTest, restartTest } from "../../../../test/test-logic";
import { toggleResultWords } from "../../../../test/words-history";
import {
  initRace,
  joinMatchmaking,
  leaveRoom,
  readyUp,
} from "../../../../tribe/tribe";
import { FaObject } from "../../../../types/font-awesome";
import { cn } from "../../../../utils/cn";
import { buildBalloonHtmlProperties } from "../../../common/Balloon";
import { Fa } from "../../../common/Fa";
import { toggleReplayDisplay } from "./replay";

export function ResultButtons(props: { glarses: boolean }): JSXElement {
  const isShiftHeld = createKeyHold("Shift");

  return (
    <div
      class={cn(
        "grid grid-flow-col justify-center gap-4 max-sm:grid-flow-row max-sm:grid-cols-2 md:col-span-2",
        getIsScreenshotting() && "hidden",
      )}
    >
      <Show
        when={isInARoom()}
        fallback={
          <>
            <ResultButton
              data-ui-element="restartTestButton"
              class="max-sm:col-span-2"
              text="Next test"
              fa={{ icon: "fa-chevron-right" }}
              onClick={() => void restartTest()}
            />
            <ResultButton
              data-ui-element="restartTestButtonWithSameWordset"
              text="Repeat test"
              fa={{ icon: "fa-sync-alt" }}
              onClick={repeatTest}
            />
            <ResultButton
              id="practiseWordsButton"
              text="Practice words"
              fa={{ icon: "fa-exclamation-triangle" }}
              onClick={() => {
                if (getConfig.mode === "zen") {
                  showNoticeNotification(
                    "Practice words is unsupported in zen mode",
                  );
                  return;
                }
                showModal("PractiseWords");
              }}
            />
          </>
        }
      >
        <Show
          when={isLeader()}
          fallback={
            <Show
              when={isMatchmakingRoom()}
              fallback={
                <ResultButton
                  id="readyButton"
                  class="max-sm:col-span-2"
                  text="Ready"
                  fa={{ icon: "fa-check" }}
                  onClick={readyUp}
                />
              }
            >
              {/* a practice while waiting: the next practice, or leave */}
              <Show when={isMatchmakingPractice()}>
                <ResultButton
                  data-ui-element="restartTestButton"
                  text="Next test"
                  fa={{ icon: "fa-chevron-right" }}
                  onClick={() => void restartTest()}
                />
                <ResultButton
                  text="Leave room"
                  fa={{ icon: "fa-door-open" }}
                  onClick={leaveRoom}
                />
              </Show>
              {/* the server runs the races: once the match is over, queue
                  again or leave */}
              <Show when={!isMatchInProgress() && !isMatchmakingPractice()}>
                <ResultButton
                  text="Queue again"
                  fa={{ icon: "fa-bolt" }}
                  onClick={() => joinMatchmaking(getRoom()?.queue ?? 0)}
                />
                <ResultButton
                  text="Leave room"
                  fa={{ icon: "fa-door-open" }}
                  onClick={leaveRoom}
                />
              </Show>
            </Show>
          }
        >
          <ResultButton
            data-ui-element="restartTestButton"
            class="max-sm:col-span-2"
            text="Next test"
            fa={{ icon: "fa-chevron-right" }}
            onClick={initRace}
          />
        </Show>
      </Show>
      <Show when={!props.glarses}>
        <ResultButton
          id="showWordHistoryButton"
          text="Toggle words history"
          fa={{ icon: "fa-align-left" }}
          onClick={() => toggleResultWords()}
        />
        <ResultButton
          id="watchReplayButton"
          text="Watch replay"
          fa={{ icon: "fa-backward" }}
          onClick={toggleReplayDisplay}
        />
        <ResultButton
          id="saveScreenshotButton"
          class="max-sm:col-span-2"
          text={"Copy screenshot to clipboard\n(shift click to download)"}
          fa={
            isShiftHeld()
              ? { icon: "fa-download" }
              : { icon: "fa-image", variant: "regular" }
          }
          onClick={(event) => {
            if (event.shiftKey) {
              void captureAndDownload();
            } else {
              void captureAndCopyToClipboard();
            }
          }}
        />
      </Show>
      <Show when={import.meta.env.DEV}>
        <ResultButton
          text="View in event log viewer (dev)"
          fa={{ icon: "fa-vials" }}
          onClick={() => {
            const log = getResultData()?.eventLog;
            if (log === undefined) return;
            showEventLogInViewer(log);
            void navigate({ to: "/event-log-viewer" });
          }}
        />
      </Show>
    </div>
  );
}

function ResultButton(props: {
  id?: string;
  class?: string;
  text: string;
  fa: FaObject;
  onClick: (event: MouseEvent) => void;
  "data-ui-element"?: string;
}): JSXElement {
  return (
    <button
      type="button"
      class={cn("text px-[2em] py-[1em]", props.class)}
      id={props.id}
      data-ui-element={props["data-ui-element"]}
      {...buildBalloonHtmlProperties({
        text: props.text,
        position: "down",
        break: props.text.includes("\n"),
      })}
      onClick={(event) => props.onClick(event)}
    >
      <Fa {...props.fa} fixedWidth />
    </button>
  );
}
