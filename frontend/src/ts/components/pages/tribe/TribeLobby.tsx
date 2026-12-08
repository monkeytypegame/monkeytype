import { JSXElement, Show } from "solid-js";
import { z } from "zod";

import { getRoutePage } from "../../../states/router";
import { showSimpleModal } from "../../../states/simple-modal";
import {
  canEditRoom,
  getRaceParticipants,
  getRoom,
  getRoomState,
  getSocketId,
  isLeader,
  isRaceParticipant,
} from "../../../states/tribe";
import tribeSocket from "../../../tribe/tribe-socket";
import { ROOM_STATE } from "../../../tribe/types";
import { FaSolidIcon } from "../../../types/font-awesome";
import { Button } from "../../common/Button";
import { TribeBars } from "./TribeBars";
import { TribeChat } from "./TribeChat";
import { TribeInviteLink } from "./TribeInviteLink";
import { TribeRoomButtons } from "./TribeRoomButtons";
import { TribeRoomConfig } from "./TribeRoomConfig";
import { TribeUserList } from "./TribeUserList";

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

export function TribeLobby(): JSXElement {
  // spectating a race that is in progress
  const showBars = (): boolean =>
    getRaceParticipants().length > 0 &&
    !isRaceParticipant(getSocketId()) &&
    getRoomState() !== ROOM_STATE.LOBBY;

  return (
    <div class="grid grid-cols-[3fr_1fr] gap-8">
      <Show when={showBars()}>
        <TribeBars class="col-span-2" showEliminated />
      </Show>
      <TribeRoomConfig />
      <TribeRoomButtons location="lobby" />
      <TribeChat isActive={getRoutePage() === "tribe"} />
      <div class="grid content-start gap-4">
        <div class="grid gap-4">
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
        </div>
        <TribeUserList />
      </div>
      <TribeInviteLink class="col-span-2" />
    </div>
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
