import { JSXElement } from "solid-js";

import { canEditRoom, getRoom, isLeader } from "../../../states/tribe";
import tribeSocket from "../../../tribe/tribe-socket";
import { Button } from "../../common/Button";

// the tribe server refuses longer names (MAX_ROOM_NAME_LENGTH in its
// src/routes/room/updateName.ts): change both together
const MAX_ROOM_NAME_LENGTH = 100;

/** room name and visibility, editable by the leader */
export function TribeRoomProperties(): JSXElement {
  const isPrivate = (): boolean => getRoom()?.isPrivate ?? false;
  const canEdit = (): boolean => isLeader() && canEditRoom();
  const setPrivate = (value: boolean): void => {
    if (value !== isPrivate()) tribeSocket.out.room.toggleVisibility();
  };
  const saveName = (value: string): void => {
    const name = value.trim();
    if (name === "" || name === getRoom()?.name) return;
    tribeSocket.out.room.updateName(name);
  };

  return (
    <div class="grid gap-2">
      <div class="text-sub">name</div>
      <input
        type="text"
        class="w-full"
        aria-label="Room name"
        maxLength={MAX_ROOM_NAME_LENGTH}
        value={getRoom()?.name ?? ""}
        disabled={!canEdit()}
        onChange={(e) => saveName(e.currentTarget.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") e.currentTarget.blur();
        }}
      />
      <div class="mt-2 text-sub">visibility</div>
      <div class="grid grid-cols-2 gap-2" role="group" aria-label="Visibility">
        <Button
          text="public"
          active={!isPrivate()}
          disabled={!canEdit()}
          onClick={() => setPrivate(false)}
        />
        <Button
          text="private"
          active={isPrivate()}
          disabled={!canEdit()}
          onClick={() => setPrivate(true)}
        />
      </div>
    </div>
  );
}
