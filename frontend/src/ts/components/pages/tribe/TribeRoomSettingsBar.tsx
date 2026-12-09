import { For, JSXElement, Show } from "solid-js";

import { showModal } from "../../../states/modals";
import { isConfigSyncing, isLeader } from "../../../states/tribe";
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

/** a section's items that are set to something */
function activeItems(titles: string[]): RoomDisplay[] {
  return sections
    .filter((section) => titles.includes(section.title))
    .flatMap((section) => shownItems(section.items))
    .filter((item) => !inactiveValues.has(itemValue(item)));
}

/**
 * The room config in one line: tribe and test values, a count of the active
 * modifiers and fail conditions. The gear opens the full config.
 */
export function TribeRoomSettingsBar(props: { class?: string }): JSXElement {
  const items = (): RoomDisplay[] => activeItems(["tribe", "test"]);
  const extraCount = (): number =>
    activeItems(["modifiers", "fail conditions"]).length;

  return (
    <div
      class={cn(
        "flex items-center justify-between gap-4 rounded-lg bg-sub-alt px-4 py-2",
        props.class,
      )}
    >
      <div class="flex flex-wrap items-center gap-x-4 gap-y-1 text-sub">
        <For each={items()}>
          {(item) => (
            <Button
              variant="text"
              class="p-0"
              fa={{ icon: item.icon }}
              text={itemValue(item) === "on" ? item.name : itemValue(item)}
              balloon={{ text: item.label, position: "up" }}
              onClick={() => openItem(item)}
            />
          )}
        </For>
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
        fa={{ icon: "fa-cog" }}
        balloon={{
          text: isLeader() ? "Room settings" : "Room info",
          position: "left",
        }}
        onClick={() => showModal("TribeRoomSettings")}
      />
    </div>
  );
}
