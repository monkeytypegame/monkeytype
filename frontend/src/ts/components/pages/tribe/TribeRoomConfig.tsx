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
import { showModal } from "../../../states/modals";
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

export type RoomDisplay = {
  subgroup: CommandsSubgroup | CommandlineSubgroupKey;
  icon: FaSolidIcon;
  label: string;
  /** shown beside the value */
  name: string;
  text: (room: Room) => string;
  showIf?: (room: Room) => boolean;
  /** opens something other than the subgroup's list */
  open?: () => void;
};

type ConfigDisplay = {
  commandsKey: string;
  icon: FaSolidIcon;
  label: string;
  name: string;
  text: (config: RoomConfig) => string;
  showIf?: (config: RoomConfig) => boolean;
  open?: () => void;
};

function fromConfigDisplay(item: ConfigDisplay): RoomDisplay {
  return {
    subgroup: item.commandsKey as CommandlineSubgroupKey,
    icon: item.icon,
    label: item.label,
    name: item.name,
    text: (room) => item.text(room.config),
    showIf: (room) => item.showIf?.(room.config) ?? true,
    open: item.open,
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
  single: "single race",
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
    name: "mode",
    text: (r) => tribeModeNames[r.tribeMode.mode],
  },
  {
    subgroup: firstToSubgroup,
    icon: "fa-trophy",
    label: "First to",
    name: "first to",
    text: (r) =>
      r.tribeMode.mode === "firstTo" ? `${r.tribeMode.config.firstTo}` : "",
    showIf: isFirstTo,
  },
  {
    subgroup: healthSubgroup,
    icon: "fa-heart",
    label: "Health",
    name: "health",
    text: (r) =>
      r.tribeMode.mode === "health" ? `${r.tribeMode.config.health}` : "",
    showIf: isHealth,
  },
  {
    subgroup: healthMultiplierSubgroup,
    icon: "fa-times",
    label: "Damage multiplier",
    name: "damage",
    text: (r) =>
      r.tribeMode.mode === "health" ? `${r.tribeMode.config.multiplier}x` : "",
    showIf: isHealth,
  },
  {
    subgroup: healthRaceMultiplierSubgroup,
    icon: "fa-chart-line",
    label: "Race multiplier",
    name: "race damage",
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
    name: "between races",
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

const testDisplay: ConfigDisplay[] = [
  {
    commandsKey: "mode",
    icon: "fa-bars",
    label: "Mode",
    name: "mode",
    text: (c) => c.mode,
  },
  {
    commandsKey: "words",
    icon: "fa-font",
    label: "Words",
    name: "words",
    text: (c) => String(c.words),
    showIf: (c) => c.mode === "words",
  },
  {
    commandsKey: "time",
    icon: "fa-clock",
    label: "Time",
    name: "time",
    text: (c) => `${c.time}s`,
    showIf: (c) => c.mode === "time",
  },
  {
    commandsKey: "quoteLength",
    icon: "fa-quote-right",
    label: "Quote length",
    name: "quote length",
    text: quoteLengthText,
    showIf: (c) => c.mode === "quote",
  },
  {
    commandsKey: "customText",
    open: () => showModal("CustomText"),
    icon: "fa-tools",
    label: "Custom Text",
    name: "text",
    text: () => "custom",
    showIf: (c) => c.mode === "custom",
  },
  {
    commandsKey: "difficulty",
    icon: "fa-star",
    label: "Difficulty",
    name: "difficulty",
    text: (c) => c.difficulty,
  },
  {
    commandsKey: "language",
    icon: "fa-globe-americas",
    label: "Language",
    name: "language",
    text: (c) => c.language,
  },
  {
    commandsKey: "punctuation",
    icon: "fa-at",
    label: "Punctuation",
    name: "punctuation",
    text: (c) => (c.punctuation ? "on" : "off"),
  },
  {
    commandsKey: "numbers",
    icon: "fa-hashtag",
    label: "Numbers",
    name: "numbers",
    text: (c) => (c.numbers ? "on" : "off"),
  },
];

const modifiersDisplay: ConfigDisplay[] = [
  {
    commandsKey: "funbox",
    icon: "fa-gamepad",
    label: "Funbox",
    name: "funbox",
    text: (c) =>
      c.funbox.length > 0 ? c.funbox.join(", ").replace(/_/g, " ") : "none",
  },
  {
    commandsKey: "customLayoutfluid",
    open: () =>
      showCommandline({ commandOverride: "setCustomLayoutfluidCustom" }),
    icon: "fa-th-large",
    label: "Custom Layout Fluid",
    name: "layouts",
    text: (c) => c.customLayoutfluid.join(","),
    showIf: (c) => c.funbox.includes("layoutfluid"),
  },
  {
    commandsKey: "customPolyglot",
    open: () => showCommandline({ commandOverride: "setCustomPolyglotCustom" }),
    icon: "fa-language",
    label: "Custom Polyglot",
    name: "languages",
    text: (c) => c.customPolyglot.join(","),
    showIf: (c) => c.funbox.includes("polyglot"),
  },
  {
    commandsKey: "lazyMode",
    icon: "fa-couch",
    label: "Lazy mode",
    name: "lazy mode",
    text: (c) => (c.lazyMode ? "on" : "off"),
  },
  {
    commandsKey: "stopOnError",
    icon: "fa-hand-paper",
    label: "Stop on error",
    name: "stop on error",
    text: (c) => c.stopOnError,
  },
];

const failConditionsDisplay: ConfigDisplay[] = [
  {
    commandsKey: "minWpm",
    icon: "fa-bomb",
    label: "Min Wpm",
    name: "min wpm",
    text: (c) => offOr(c.minWpm === "off", `${c.minWpmCustomSpeed} wpm`),
  },
  {
    commandsKey: "minAcc",
    icon: "fa-bomb",
    label: "Min Acc",
    name: "min acc",
    text: (c) => offOr(c.minAcc === "off", `${c.minAccCustom}%`),
  },
  {
    commandsKey: "minBurst",
    icon: "fa-bomb",
    label: "Min Burst",
    name: "min burst",
    text: (c) => offOr(c.minBurst === "off", `${c.minBurstCustomSpeed} wpm`),
  },
];

export const sections: { title: string; items: RoomDisplay[] }[] = [
  { title: "tribe", items: tribeModeDisplay },
  { title: "test", items: testDisplay.map(fromConfigDisplay) },
  { title: "modifiers", items: modifiersDisplay.map(fromConfigDisplay) },
  {
    title: "fail conditions",
    items: failConditionsDisplay.map(fromConfigDisplay),
  },
];

/** values that mean the setting does nothing: dimmed */
export const inactiveValues = new Set(["off", "none"]);

/** a section's items that apply to the room's config */
export function shownItems(items: RoomDisplay[]): RoomDisplay[] {
  const room = getRoom();
  if (room === undefined) return [];
  return items.filter((item) => item.showIf?.(room) ?? true);
}

/** an item's value in the room's config */
export function itemValue(item: RoomDisplay): string {
  const room = getRoom();
  return room === undefined ? "" : item.text(room);
}

/** the leader changes an item from the commandline */
export function openItem(item: RoomDisplay): void {
  if (!isLeader()) return;
  if (item.open !== undefined) {
    item.open();
    return;
  }
  showCommandline({ subgroupOverride: item.subgroup });
}

/**
 * Current room config, in sections. The leader can click an item to change
 * it.
 */
export function TribeRoomConfig(props: { class?: string }): JSXElement {
  return (
    <div
      class={cn(
        "grid grid-cols-[repeat(auto-fit,minmax(13rem,1fr))] gap-x-12 gap-y-6 select-none",
        props.class,
      )}
    >
      <For each={sections}>
        {(section, index) => (
          <div class="grid max-w-72 min-w-0 content-start gap-1">
            <div class="text-sub">
              {section.title}
              <Show when={index() === 1 && isConfigSyncing()}>
                <Fa
                  icon="fa-circle-notch"
                  spin
                  fixedWidth
                  class="ml-2 text-main"
                />
              </Show>
            </div>
            <For each={shownItems(section.items)}>
              {(item) => {
                const value = (): string => itemValue(item);
                return (
                  <Button
                    variant="text"
                    class="group w-full min-w-0 justify-start px-0 py-[0.2em] text-left"
                    balloon={{ text: item.label, position: "up" }}
                    disabled={!canEditRoom()}
                    onClick={() => openItem(item)}
                  >
                    <Fa icon={item.icon} fixedWidth class="text-main" />
                    <span class="whitespace-nowrap text-sub transition-colors group-hover:text-text">
                      {item.name}
                    </span>
                    <span
                      class={cn(
                        "ml-auto truncate pl-4",
                        inactiveValues.has(value()) ? "text-sub" : "text-text",
                      )}
                    >
                      {value()}
                    </span>
                  </Button>
                );
              }}
            </For>
          </div>
        )}
      </For>
    </div>
  );
}
