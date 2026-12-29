import { createColumnHelper } from "@tanstack/solid-table";
import { JSXElement } from "solid-js";

import {
  AdminPlayer,
  AdminRoomDebug,
  formatShortDuration,
} from "../../../tribe/tribe-admin";
import {
  getBrowserText,
  getLastUpdateText,
  getPingText,
  getProgressText,
} from "../../../tribe/tribe-admin-debug";
import { Button } from "../../common/Button";
import { DiscordAvatar } from "../../common/DiscordAvatar";
import {
  DataTable,
  DataTableColumnDef,
  DataTableFeatures,
} from "../../common/table/DataTable";

type DebugPlayer = AdminRoomDebug["players"][number];
type Player = AdminPlayer & Partial<DebugPlayer>;

const noWrap = { class: "whitespace-nowrap" };

function getTags(player: AdminPlayer): string {
  return [
    // guests are named "Guest" until a room makes the name unique
    player.isGuest && player.name !== "Guest" && "guest",
    player.isLeader && "leader",
    player.isQueued && "in the queue",
  ]
    .filter(Boolean)
    .join(", ");
}

/** Players as a table, to kick; with their debug data for a room's. */
export function TribeAdminPlayers(props: {
  players: Player[];
  hasDebugData?: boolean;
  /** the server's clock */
  now: number;
  onKick: (player: AdminPlayer) => void;
}): JSXElement {
  const defineColumn = createColumnHelper<DataTableFeatures, Player>().accessor;

  const nameColumn = defineColumn((player) => player.name.toLowerCase(), {
    id: "name",
    header: "player",
    cell: (info) => (
      <div class="flex items-center gap-2">
        <DiscordAvatar
          discordId={info.row.original.discordId}
          discordAvatar={info.row.original.discordAvatar}
          class="shrink-0 text-lg text-text"
        />
        <div>
          <span class="text-sm wrap-anywhere text-text">
            {info.row.original.name}
          </span>
          <span class="ml-2 text-sub">{getTags(info.row.original)}</span>
        </div>
      </div>
    ),
  });
  const connectedColumn = defineColumn("connectedAt", {
    header: "connected",
    cell: (info) => formatShortDuration(props.now - info.getValue()),
    meta: { breakpoint: "sm", cellMeta: noWrap },
  });
  const kickColumn = defineColumn("id", {
    id: "kick",
    header: "",
    enableSorting: false,
    cell: (info) => (
      <Button
        text="kick"
        // odd rows have the button's own background
        class="px-4 max-sm:px-2 [tr:nth-child(odd)_&]:[--themable-button-bg:var(--bg-color)]"
        onClick={() => props.onKick(info.row.original)}
      />
    ),
    meta: { align: "right" },
  });
  const debugColumns: DataTableColumnDef<Player>[] = [
    defineColumn("status", {
      header: "status",
      cell: (info) => (
        <>
          <div>{info.getValue()}</div>
          <div class="text-sub">
            {info.row.original.score === undefined
              ? ""
              : `score ${info.row.original.score}`}
          </div>
        </>
      ),
      meta: { cellMeta: noWrap },
    }),
    defineColumn((player) => player.progress?.progress ?? -1, {
      id: "progress",
      header: "progress",
      cell: (info) => getProgressText(info.row.original as DebugPlayer),
      meta: { breakpoint: "md", cellMeta: noWrap },
    }),
    defineColumn((player) => player.lastTickAt ?? Infinity, {
      id: "lastUpdate",
      header: "last update",
      cell: (info) =>
        getLastUpdateText(info.row.original as DebugPlayer, props.now),
      meta: { breakpoint: "sm", cellMeta: noWrap },
    }),
    defineColumn((player) => player.roundTrip?.last ?? -1, {
      id: "ping",
      header: "ping",
      sortDescFirst: true,
      cell: (info) => getPingText(info.row.original as DebugPlayer),
      meta: { breakpoint: "sm", cellMeta: noWrap },
    }),
    defineColumn((player) => getBrowserText(player.userAgent), {
      id: "client",
      header: "client",
      cell: (info) => (
        <>
          <div>{info.getValue()}</div>
          <div class="text-sub">{info.row.original.transport}</div>
        </>
      ),
      meta: { breakpoint: "lg", cellMeta: noWrap },
    }),
  ];
  const plainColumns: DataTableColumnDef<Player>[] = [
    nameColumn,
    connectedColumn,
    kickColumn,
  ];
  const allColumns: DataTableColumnDef<Player>[] = [
    nameColumn,
    ...debugColumns,
    connectedColumn,
    kickColumn,
  ];

  return (
    <DataTable
      id={props.hasDebugData ? "tribeAdminRoomPlayers" : "tribeAdminPlayers"}
      columns={props.hasDebugData ? allColumns : plainColumns}
      data={props.players}
      bodyCellClass="text-xs"
      noDataRow={{ content: "No players" }}
    />
  );
}
