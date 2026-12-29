import { For, JSXElement } from "solid-js";

import { AdminPlayer, formatShortDuration } from "../../../tribe/tribe-admin";
import { Button } from "../../common/Button";

export type PlayerActions = {
  onKick: (player: AdminPlayer) => void;
  onBlock: (player: AdminPlayer, minutes: 60 | 1440) => void;
};

function getTags(player: AdminPlayer): string {
  return [
    // guests are named "Guest" until a room makes the name unique
    player.isGuest && player.name !== "Guest" && "guest",
    player.isLeader && "leader",
    player.isSpectating && "spectating",
    player.isQueued && "in the queue",
  ]
    .filter(Boolean)
    .join(", ");
}

/** Players, each with what an admin can do to them. */
export function TribeAdminPlayers(
  props: PlayerActions & {
    players: AdminPlayer[];
    /** the server's clock */
    now: number;
  },
): JSXElement {
  return (
    <div>
      <For each={props.players}>
        {(player) => (
          <div class="flex flex-wrap items-center gap-x-4 rounded px-4">
            <div class="min-w-32 grow wrap-anywhere text-text">
              {player.name}
              <span class="ml-2 text-xs text-sub">{getTags(player)}</span>
            </div>
            <div class="text-xs whitespace-nowrap text-sub">
              here for {formatShortDuration(props.now - player.connectedAt)}
            </div>
            <div class="flex text-xs">
              <Button
                variant="text"
                text="kick"
                onClick={() => props.onKick(player)}
              />
              <Button
                variant="text"
                text="block 1h"
                onClick={() => props.onBlock(player, 60)}
              />
              <Button
                variant="text"
                text="block 24h"
                onClick={() => props.onBlock(player, 1440)}
              />
            </div>
          </div>
        )}
      </For>
    </div>
  );
}
