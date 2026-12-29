import { JSXElement } from "solid-js";

import { hideModal } from "../../states/modals";
import { createRoom } from "../../tribe/tribe";
import { AnimatedModal } from "../common/AnimatedModal";
import { TribeMenuButton } from "../pages/tribe/TribeMenuButton";

const modalId = "TribeCreateRoom";

/** Asks who the new room is for: picking creates it. */
export function TribeCreateRoomModal(): JSXElement {
  const create = (isPrivate: boolean): void => {
    hideModal(modalId);
    createRoom(isPrivate);
  };

  return (
    <AnimatedModal id={modalId} modalClass="max-w-md">
      {/* public a bit larger: the public rooms need rooms */}
      <div class="grid grid-rows-[15rem_5rem] gap-4">
        <TribeMenuButton
          icon="fa-lock-open"
          text="Public"
          subtext="Anyone can join via the room browser"
          onClick={() => create(false)}
        />
        <TribeMenuButton
          class="text-[0.75em]"
          icon="fa-lock"
          text="Private"
          subtext="Join by code or link only"
          onClick={() => create(true)}
        />
      </div>
    </AnimatedModal>
  );
}
