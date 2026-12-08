import { For, JSXElement, Show } from "solid-js";

import {
  firstToSubgroup,
  healthMultiplierSubgroup,
  healthRaceMultiplierSubgroup,
  healthSubgroup,
  secondsBetweenRaceSubgroup,
  tribeModeSubgroup,
} from "../../../commandline/lists/tribe-mode";
import {
  CommandlineSubgroupKey,
  CommandsSubgroup,
} from "../../../commandline/types";
import { showCommandline } from "../../../states/commandline";
import {
  canEditRoom,
  getRoom,
  isConfigSyncing,
  isLeader,
} from "../../../states/tribe";
import { Room, RoomConfig } from "../../../tribe/types";
import { FaSolidIcon } from "../../../types/font-awesome";
import { cn } from "../../../utils/cn";
import { Button } from "../../common/Button";
import { Fa } from "../../common/Fa";

type RoomDisplay = {
  subgroup: CommandsSubgroup | CommandlineSubgroupKey;
  icon: FaSolidIcon;
  label: string;
  text: (room: Room) => string;
  showIf?: (room: Room) => boolean;
};

type ConfigDisplay = {
  commandsKey: string;
  icon: FaSolidIcon;
  label: string;
  text: (config: RoomConfig) => string;
  showIf?: (config: RoomConfig) => boolean;
};

function fromConfigDisplay(item: ConfigDisplay): RoomDisplay {
  return {
    subgroup: item.commandsKey as CommandlineSubgroupKey,
    icon: item.icon,
    label: item.label,
    text: (room) => item.text(room.config),
    showIf: (room) => item.showIf?.(room.config) ?? true,
  };
}

function isFirstTo(room: Room): boolean {
  return room.tribeMode.mode === "firstTo";
}

function isHealth(room: Room): boolean {
  return room.tribeMode.mode === "health";
}

function playsMatches(room: Room): boolean {
  return room.tribeMode.mode !== "single";
}

const tribeModeNames: Record<Room["tribeMode"]["mode"], string> = {
  single: "single",
  firstTo: "first to",
  health: "health",
};

// room settings, not test config: they're sent to the server, never written
// to the user config
const tribeModeDisplay: RoomDisplay[] = [
  {
    subgroup: tribeModeSubgroup,
    icon: "fa-users",
    label: "Tribe mode",
    text: (r) => tribeModeNames[r.tribeMode.mode],
  },
  {
    subgroup: firstToSubgroup,
    icon: "fa-trophy",
    label: "First to",
    text: (r) =>
      r.tribeMode.mode === "firstTo" ? `${r.tribeMode.config.firstTo}` : "",
    showIf: isFirstTo,
  },
  {
    subgroup: healthSubgroup,
    icon: "fa-heart",
    label: "Health",
    text: (r) =>
      r.tribeMode.mode === "health" ? `${r.tribeMode.config.health}` : "",
    showIf: isHealth,
  },
  {
    subgroup: healthMultiplierSubgroup,
    icon: "fa-times",
    label: "Damage multiplier",
    text: (r) =>
      r.tribeMode.mode === "health" ? `${r.tribeMode.config.multiplier}x` : "",
    showIf: isHealth,
  },
  {
    subgroup: healthRaceMultiplierSubgroup,
    icon: "fa-chart-line",
    label: "Race multiplier",
    text: (r) =>
      r.tribeMode.mode === "health"
        ? `${r.tribeMode.config.raceMultiplier}x`
        : "",
    showIf: isHealth,
  },
  {
    subgroup: secondsBetweenRaceSubgroup,
    icon: "fa-hourglass-half",
    label: "Seconds between races",
    text: (r) =>
      r.tribeMode.mode === "single"
        ? ""
        : `${r.tribeMode.config.secondsBetweenRace}s`,
    showIf: playsMatches,
  },
];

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

const roomDisplay: RoomDisplay[] = [
  ...tribeModeDisplay,
  ...configDisplay.map(fromConfigDisplay),
];

/**
 * Current room config. The leader can click an item to change it.
 */
export function TribeRoomConfig(props: { class?: string }): JSXElement {
  const items = (): RoomDisplay[] => {
    const room = getRoom();
    if (room === undefined) return [];
    return roomDisplay.filter((item) => item.showIf?.(room) ?? true);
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
              text={getRoom() !== undefined ? item.text(getRoom() as Room) : ""}
              balloon={{ text: item.label, position: "up" }}
              disabled={!canEditRoom()}
              onClick={() => {
                if (!isLeader()) return;
                showCommandline({ subgroupOverride: item.subgroup });
              }}
            />
          )}
        </For>
      </div>
    </div>
  );
}
