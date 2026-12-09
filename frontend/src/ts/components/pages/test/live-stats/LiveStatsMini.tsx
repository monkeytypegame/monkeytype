import { Show } from "solid-js";

import { getConfig } from "../../../../config/store";
import {
  getLiveAccText,
  getLiveBurstText,
  getLiveSpeedText,
  getTimerText,
  isTimerFlashHidden,
  showLiveStats,
} from "../../../../states/live-stats";
import {
  getRaceCountdown,
  isMatchmakingWaiting,
} from "../../../../states/tribe";
import { cn } from "../../../../utils/cn";
import { AnimeShow } from "../../../common/anime";
import { TribeDeltaText } from "../tribe/TribeDeltaText";
import { liveStatsTextColor } from "./styles";

export function LiveStatsMini() {
  const isTape = () => getConfig.tapeMode !== "off";

  return (
    <div class="full-width relative">
      <div
        class={cn("mt-[-1.25em] flex h-0 w-0 gap-[0.5em] leading-[1em]", {
          "justify-center": isTape(),
          "justify-start": !isTape(),
          ...liveStatsTextColor(),
        })}
        style={{
          "font-size": `${getConfig.fontSize}rem`,
          opacity: getConfig.timerOpacity,
          "margin-left": isTape() ? `${getConfig.tapeMargin}%` : "0.25em",
        }}
      >
        {/* a matchmaking room's wait shows it in the header */}
        <Show when={!isMatchmakingWaiting() && getRaceCountdown()}>
          {(countdown) => <div>{countdown()}</div>}
        </Show>
        <AnimeShow
          when={
            showLiveStats() &&
            ["mini", "flash_mini"].includes(getConfig.timerStyle)
          }
        >
          {/* the fade animates the wrapper opacity, so the flash gate lives on the child */}
          <div style={{ opacity: isTimerFlashHidden() ? 0 : 1 }}>
            {getTimerText()}
          </div>
        </AnimeShow>
        <AnimeShow
          when={showLiveStats() && getConfig.liveSpeedStyle === "mini"}
        >
          {getLiveSpeedText()}
        </AnimeShow>
        <AnimeShow when={showLiveStats() && getConfig.liveAccStyle === "mini"}>
          {getLiveAccText()}
        </AnimeShow>
        <AnimeShow
          when={showLiveStats() && getConfig.liveBurstStyle === "mini"}
        >
          {getLiveBurstText()}
        </AnimeShow>
      </div>
      <TribeDeltaText />
    </div>
  );
}
