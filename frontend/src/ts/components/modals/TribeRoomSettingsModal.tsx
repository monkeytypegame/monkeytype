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
      modalClass="max-w-4xl"
    >
      <div class="grid gap-8">
        <div class="flex gap-12">
          <TribeRoomProperties />
        </div>
        <TribeRoomConfig />
      </div>
    </AnimatedModal>
  );
}
