import { JSXElement } from "solid-js";

import { isLeader } from "../../states/tribe";
import { AnimatedModal } from "../common/AnimatedModal";
import { TribeRoomConfig } from "../pages/tribe/TribeRoomConfig";
import { TribeRoomProperties } from "../pages/tribe/TribeRoomProperties";

export function TribeRoomSettingsModal(): JSXElement {
  return (
    <AnimatedModal
      id="TribeRoomSettings"
      title={isLeader() ? "Room settings" : "Room info"}
      modalClass="max-w-2xl"
    >
      <div class="grid grid-cols-1 gap-4">
        <TribeRoomProperties />
        <div class="h-1 rounded bg-sub-alt"></div>
        <TribeRoomConfig />
      </div>
    </AnimatedModal>
  );
}
