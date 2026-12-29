import { createColumnHelper } from "@tanstack/solid-table";
import { JSXElement, Show } from "solid-js";

import { AdminRoomDebug } from "../../../tribe/tribe-admin";
import {
  getLastUpdateText,
  getRaceText,
} from "../../../tribe/tribe-admin-debug";
import {
  DataTable,
  DataTableColumnDef,
  DataTableFeatures,
} from "../../common/table/DataTable";

type Player = AdminRoomDebug["players"][number];

const noWrap = { class: "whitespace-nowrap" };

/** What each racer sent in their race ticks, while a race is being typed. */
export function TribeAdminRaceTicks(props: {
  room: AdminRoomDebug;
}): JSXElement {
  const defineColumn = createColumnHelper<DataTableFeatures, Player>().accessor;
  const columns: DataTableColumnDef<Player>[] = [
    defineColumn("name", {
      header: "player",
      cell: (info) => (
        <span class="text-sm wrap-anywhere text-text">{info.getValue()}</span>
      ),
    }),
    defineColumn((player) => player.tick?.key, {
      id: "key",
      header: "key",
      meta: { breakpoint: "md" },
    }),
    defineColumn((player) => player.tick?.count, {
      id: "count",
      header: "ticks",
      cell: (info) => (
        <>
          <div>{info.getValue()}</div>
          <div class="text-sub">
            {info.row.original.tick?.mistakeCount} with a mistake
          </div>
        </>
      ),
      meta: { cellMeta: noWrap },
    }),
    defineColumn((player) => player.tick?.position?.[0] ?? -1, {
      id: "caret",
      header: "caret",
      cell: (info) => (
        <Show when={info.row.original.tick?.position} fallback="-">
          {(position) => (
            <>
              <div>
                word {position()[0]}, letter {position()[1]}
              </div>
              <div class="text-sub">
                at {(position()[2] / 1000).toFixed(2)}s
              </div>
            </>
          )}
        </Show>
      ),
      meta: { cellMeta: noWrap },
    }),
    defineColumn((player) => player.progress?.wpm ?? "-", {
      id: "wpm",
      header: "wpm",
      meta: { breakpoint: "sm" },
    }),
    defineColumn((player) => player.tick?.raw ?? "-", {
      id: "raw",
      header: "raw",
      meta: { breakpoint: "sm" },
    }),
    defineColumn((player) => player.progress?.acc ?? "-", {
      id: "acc",
      header: "acc",
      meta: { breakpoint: "sm" },
    }),
    defineColumn((player) => player.progress?.progress, {
      id: "progress",
      header: "progress",
      cell: ({ getValue }) => {
        const value = getValue() as number | undefined;
        return value === undefined ? "-" : `${value.toFixed(1)}%`;
      },
      meta: { breakpoint: "sm" },
    }),
    defineColumn(
      (player) =>
        player.tick?.afk === undefined ? "-" : player.tick.afk ? "yes" : "no",
      { id: "afk", header: "afk", meta: { breakpoint: "md" } },
    ),
    defineColumn((player) => player.lastTickAt ?? 0, {
      id: "last",
      header: "last tick",
      cell: (info) => getLastUpdateText(info.row.original, props.room.now),
      meta: { breakpoint: "xs", cellMeta: noWrap },
    }),
  ];

  return (
    <div class="grid gap-2 *:min-w-0">
      <div class="text-xs text-sub">{getRaceText(props.room)}</div>
      <DataTable
        id="tribeAdminRaceTicks"
        columns={columns}
        data={props.room.players.filter((it) => it.tick !== undefined)}
        bodyCellClass="text-xs"
        noDataRow={{ content: "No racers" }}
      />
    </div>
  );
}
