import { For, JSXElement, Show } from "solid-js";

import {
  healthMultiplierSubgroup,
  healthRaceMultiplierSubgroup,
  secondsBetweenRaceSubgroup,
} from "../../../commandline/lists/tribe-mode";
import { showModal } from "../../../states/modals";
import { isConfigSyncing } from "../../../states/tribe";
import { cn } from "../../../utils/cn";
import { Button } from "../../common/Button";
import { Fa } from "../../common/Fa";
import {
  inactiveValues,
  itemValue,
  openItem,
  type RoomDisplay,
  sections,
  shownItems,
} from "./TribeRoomConfig";

/** test settings shown in the bar although they're modifiers */
const quickModifiers = new Set<RoomDisplay["subgroup"]>(["stopOnError"]);

/** tribe settings left to the modal */
const modalOnly = new Set<RoomDisplay["subgroup"]>([
  healthMultiplierSubgroup,
  healthRaceMultiplierSubgroup,
  secondsBetweenRaceSubgroup,
]);

/** a section's items that are set to something */
function activeItems(
  titles: string[],
  include: (item: RoomDisplay) => boolean = () => true,
): RoomDisplay[] {
  return sections
    .filter((section) => titles.includes(section.title))
    .flatMap((section) => shownItems(section.items))
    .filter((item) => include(item))
    .filter((item) => !inactiveValues.has(itemValue(item)));
}

function quickText(item: RoomDisplay): string {
  const value = itemValue(item);
  if (value === "on") return item.name;
  if (item.subgroup === "stopOnError") return `stop on ${value}`;
  return value;
}

function QuickItem(props: { item: RoomDisplay }): JSXElement {
  return (
    <Button
      variant="text"
      class="p-0"
      fa={{ icon: props.item.icon }}
      text={quickText(props.item)}
      balloon={{ text: props.item.label, position: "up" }}
      onClick={() => openItem(props.item)}
    />
  );
}

/**
 * The room config in one line: the tribe mode and its main value, test values
 * (and stop on error), a
 * count of the other active modifiers and fail conditions. The gear opens the
 * full config.
 */
export function TribeRoomSettingsBar(props: { class?: string }): JSXElement {
  const tribeItems = (): RoomDisplay[] =>
    activeItems(["tribe"], (item) => !modalOnly.has(item.subgroup));
  const testItems = (): RoomDisplay[] => [
    ...activeItems(["test"]),
    ...activeItems(["modifiers"], (item) => quickModifiers.has(item.subgroup)),
  ];
  const extraCount = (): number =>
    activeItems(
      ["modifiers", "fail conditions"],
      (item) => !quickModifiers.has(item.subgroup),
    ).length;

  return (
    <div
      class={cn(
        "flex items-center justify-between gap-4 rounded-lg bg-sub-alt px-4 py-2",
        props.class,
      )}
    >
      <div class="flex flex-wrap items-center gap-x-4 gap-y-1 text-sub">
        <For each={tribeItems()}>{(item) => <QuickItem item={item} />}</For>
        <div class="h-5 w-1 rounded bg-bg"></div>
        <For each={testItems()}>{(item) => <QuickItem item={item} />}</For>
        <Show when={extraCount() > 0}>
          <Button
            variant="text"
            class="p-0 text-main"
            text={`+${extraCount()} more`}
            onClick={() => showModal("TribeRoomSettings")}
          />
        </Show>
        <Show when={isConfigSyncing()}>
          <Fa icon="fa-circle-notch" spin class="text-main" />
        </Show>
      </div>
      <Button
        variant="text"
        class="whitespace-nowrap"
        fa={{ icon: "fa-cog" }}
        text="more settings"
        onClick={() => showModal("TribeRoomSettings")}
      />
    </div>
  );
}
