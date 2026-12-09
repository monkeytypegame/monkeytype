import { JSXElement, Show } from "solid-js";
import { z } from "zod";

import { showSimpleModal } from "../../../states/simple-modal";
import { canEditRoom, getRoom, isLeader } from "../../../states/tribe";
import tribeSocket from "../../../tribe/tribe-socket";
import { FaSolidIcon } from "../../../types/font-awesome";
import { Button } from "../../common/Button";

function showRoomNameModal(): void {
  showSimpleModal({
    title: "Change Room Name",
    buttonText: "Save",
    schema: z.object({
      newName: z.string().trim().min(1, "Room name cannot be empty"),
    }),
    inputs: {
      newName: {
        type: "text",
        placeholder: "New room name",
        initVal: getRoom()?.name ?? "",
      },
    },
    execFn: async ({ newName }) => {
      tribeSocket.out.room.updateName(newName.trim());
      return { status: "success", showNotification: false };
    },
  });
}

/** room name and visibility, editable by the leader */
export function TribeRoomProperties(): JSXElement {
  return (
    <>
      <RoomProperty
        title="name"
        value={getRoom()?.name ?? ""}
        icon="fa-pencil-alt"
        onClick={showRoomNameModal}
      />
      <RoomProperty
        title="visibility"
        value={getRoom()?.isPrivate ? "private" : "public"}
        icon={getRoom()?.isPrivate ? "fa-lock" : "fa-lock-open"}
        onClick={() => tribeSocket.out.room.toggleVisibility()}
      />
    </>
  );
}

function RoomProperty(props: {
  title: string;
  value: string;
  icon: FaSolidIcon;
  onClick: () => void;
}): JSXElement {
  return (
    <div>
      <div class="text-sub">{props.title}</div>
      <div class="grid w-max grid-cols-[1fr_auto] items-center">
        <div>{props.value}</div>
        <Show when={isLeader()}>
          <Button
            variant="text"
            class="ml-0.5 p-[0.3rem] text-xs"
            fa={{ icon: props.icon, fixedWidth: true }}
            disabled={!canEditRoom()}
            onClick={() => props.onClick()}
          />
        </Show>
      </div>
    </div>
  );
}
