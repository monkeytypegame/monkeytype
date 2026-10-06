import { ConfigKey } from "@monkeytype/schemas/configs";
import { For, JSXElement, Show } from "solid-js";

import { showCommandline } from "../../../states/commandline";
import {
  canEditRoom,
  getRoom,
  isConfigSyncing,
  isLeader,
} from "../../../states/tribe";
import { RoomConfig } from "../../../tribe/types";
import { FaSolidIcon } from "../../../types/font-awesome";
import { cn } from "../../../utils/cn";
import { Button } from "../../common/Button";
import { Fa } from "../../common/Fa";

type ConfigDisplay = {
  commandsKey: string;
  icon: FaSolidIcon;
  label: string;
  text: (config: RoomConfig) => string;
  showIf?: (config: RoomConfig) => boolean;
};

function quoteLengthText(config: RoomConfig): string {
  if (config.quoteLength.length === 4) return "any";
  const names = ["short", "medium", "long", "thicc"];
  return config.quoteLength.map((ql) => names[ql]).join(",");
}

function offOr(isOff: boolean, text: string): string {
  return isOff ? "off" : text;
}

const configDisplay: ConfigDisplay[] = [
  {
    commandsKey: "mode",
    icon: "fa-bars",
    label: "Mode",
    text: (c) => c.mode,
  },
  {
    commandsKey: "words",
    icon: "fa-font",
    label: "Words",
    text: (c) => String(c.words),
    showIf: (c) => c.mode === "words",
  },
  {
    commandsKey: "time",
    icon: "fa-clock",
    label: "Time",
    text: (c) => `${c.time}s`,
    showIf: (c) => c.mode === "time",
  },
  {
    commandsKey: "quoteLength",
    icon: "fa-quote-right",
    label: "Quote length",
    text: quoteLengthText,
    showIf: (c) => c.mode === "quote",
  },
  {
    commandsKey: "customText",
    icon: "fa-tools",
    label: "Custom Text",
    text: () => "custom",
    showIf: (c) => c.mode === "custom",
  },
  {
    commandsKey: "difficulty",
    icon: "fa-star",
    label: "Difficulty",
    text: (c) => c.difficulty,
  },
  {
    commandsKey: "languages",
    icon: "fa-globe-americas",
    label: "Language",
    text: (c) => c.language,
  },
  {
    commandsKey: "punctuation",
    icon: "fa-at",
    label: "Punctuation",
    text: (c) => (c.punctuation ? "on" : "off"),
  },
  {
    commandsKey: "numbers",
    icon: "fa-hashtag",
    label: "Numbers",
    text: (c) => (c.numbers ? "on" : "off"),
  },
  {
    commandsKey: "funbox",
    icon: "fa-gamepad",
    label: "Funbox",
    text: (c) =>
      c.funbox.length > 0 ? c.funbox.join(", ").replace(/_/g, " ") : "none",
  },
  {
    commandsKey: "lazyMode",
    icon: "fa-couch",
    label: "Lazy mode",
    text: (c) => (c.lazyMode ? "on" : "off"),
  },
  {
    commandsKey: "stopOnError",
    icon: "fa-hand-paper",
    label: "Stop on error",
    text: (c) => offOr(c.stopOnError === "off", `stop on ${c.stopOnError}`),
  },
  {
    commandsKey: "minWpm",
    icon: "fa-bomb",
    label: "Min Wpm",
    text: (c) => offOr(c.minWpm === "off", `min ${c.minWpmCustomSpeed} wpm`),
  },
  {
    commandsKey: "minAcc",
    icon: "fa-bomb",
    label: "Min Acc",
    text: (c) => offOr(c.minAcc === "off", `min ${c.minAccCustom}%`),
  },
  {
    commandsKey: "minBurst",
    icon: "fa-bomb",
    label: "Min Burst",
    text: (c) =>
      offOr(c.minBurst === "off", `min ${c.minBurstCustomSpeed} wpm`),
  },
  {
    commandsKey: "customLayoutfluid",
    icon: "fa-th-large",
    label: "Custom Layout Fluid",
    text: (c) => c.customLayoutfluid.join(","),
    showIf: (c) => c.funbox.includes("layoutfluid"),
  },
  {
    commandsKey: "customPolyglot",
    icon: "fa-language",
    label: "Custom Polyglot",
    text: (c) => c.customPolyglot.join(","),
    showIf: (c) => c.funbox.includes("polyglot"),
  },
];

/**
 * Current room config. The leader can click an item to change it.
 */
export function TribeRoomConfig(props: { class?: string }): JSXElement {
  const items = (): ConfigDisplay[] => {
    const config = getRoom()?.config;
    if (config === undefined) return [];
    return configDisplay.filter((item) => item.showIf?.(config) ?? true);
  };

  return (
    <div class={cn("select-none", props.class)}>
      <div class="text-sub">
        current config
        <Show when={isConfigSyncing()}>
          <Fa icon="fa-circle-notch" spin fixedWidth class="ml-2 text-main" />
        </Show>
      </div>
      <div class="grid grid-cols-4 justify-items-center">
        <For each={items()}>
          {(item) => (
            <Button
              variant="text"
              class="w-full text-text [&_.fas]:text-main"
              fa={{ icon: item.icon }}
              text={
                getRoom()?.config !== undefined
                  ? item.text(getRoom()?.config as RoomConfig)
                  : ""
              }
              balloon={{ text: item.label, position: "up" }}
              disabled={!canEditRoom()}
              onClick={() => {
                if (!isLeader()) return;
                showCommandline({
                  subgroupOverride: item.commandsKey as ConfigKey,
                });
              }}
            />
          )}
        </For>
      </div>
    </div>
  );
}
