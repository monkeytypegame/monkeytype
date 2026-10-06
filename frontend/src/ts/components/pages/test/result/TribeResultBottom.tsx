import { JSXElement } from "solid-js";

import { getIsScreenshotting } from "../../../../states/core";
import { getShowResult } from "../../../../states/result";
import { isInARoom } from "../../../../states/tribe";
import { cn } from "../../../../utils/cn";
import { Fa } from "../../../common/Fa";

export function TribeResultBottom(): JSXElement {
  return (
    <div
      class={cn(
        "content-grid full-width",
        (!(getShowResult() && isInARoom()) || getIsScreenshotting()) &&
          "hidden",
      )}
    >
      <div id="tribeResultBottom">
        <div class="chat">
          <div class="title">chat</div>
          <div class="messages"></div>
          <div class="input">
            <div class="emojiSuggestion hidden"></div>
            <input
              type="text"
              placeholder="Send a message (press / to focus)"
            />
          </div>
          <div class="whoIsTyping"></div>
        </div>
        <div class="buttons">
          <button type="button" class="startTestButton">
            <Fa icon="fa-chevron-right" /> Next test
          </button>
          <button type="button" class="backToLobbyButton">
            <Fa icon="fa-home" /> Back to lobby
          </button>
          <div class="readyButtonGroup">
            <button type="button" class="userReadyButton">
              <Fa icon="fa-check" /> Ready
            </button>
            <button
              type="button"
              class="autoReadyButton"
              data-balloon-pos="left"
              aria-label="Auto ready"
            >
              <Fa icon="fa-magic" fixedWidth />
            </button>
          </div>
          <button type="button" class="userAfkButton">
            <Fa icon="fa-mug-hot" /> Take a break
          </button>
          <button type="button" class="leaveRoomButton">
            <Fa icon="fa-door-open" /> Leave room
          </button>
        </div>
        <div class="userlist">
          <div class="title">users</div>
          <div class="list"></div>
        </div>
        <div class="inviteLink">
          <div class="code">
            <div class="title">room code</div>
            <button
              type="button"
              class="text"
              aria-label="Click to copy"
              data-balloon-pos="up"
            ></button>
          </div>
          <button type="button" class="link textButton"></button>
        </div>
      </div>
    </div>
  );
}
