import { createColumnHelper } from "@tanstack/solid-table";
import { JSXElement } from "solid-js";

import { AdminRoomDebug } from "../../../tribe/tribe-admin";
import { getResultNote } from "../../../tribe/tribe-admin-debug";
import {
  DataTable,
  DataTableColumnDef,
  DataTableFeatures,
} from "../../common/table/DataTable";

type Player = AdminRoomDebug["players"][number];

const columns = getColumns();

/** The last race's results, as the server has them. */
export function TribeAdminResults(props: { players: Player[] }): JSXElement {
  return (
    <DataTable
      id="tribeAdminResults"
      columns={columns}
      data={props.players}
      bodyCellClass="text-xs"
    />
  );
}

function getColumns(): DataTableColumnDef<Player>[] {
  const defineColumn = createColumnHelper<DataTableFeatures, Player>().accessor;
  return [
    defineColumn((player) => player.result?.place ?? "-", {
      id: "place",
      header: "#",
      meta: { cellMeta: { class: "w-0" } },
    }),
    defineColumn("name", {
      header: "player",
      cell: (info) => (
        <span class="text-sm wrap-anywhere text-text">{info.getValue()}</span>
      ),
    }),
    defineColumn((player) => player.result?.wpm ?? "-", {
      id: "wpm",
      header: "wpm",
    }),
    defineColumn((player) => player.result?.raw ?? "-", {
      id: "raw",
      header: "raw",
      meta: { breakpoint: "sm" },
    }),
    defineColumn((player) => player.result?.acc ?? "-", {
      id: "acc",
      header: "acc",
    }),
    defineColumn((player) => player.result?.consistency ?? "-", {
      id: "consistency",
      header: "consistency",
      meta: { breakpoint: "md" },
    }),
    defineColumn((player) => player.result?.testDuration ?? 0, {
      id: "duration",
      header: "duration",
      cell: ({ getValue }) => `${getValue()}s`,
      meta: { breakpoint: "sm" },
    }),
    defineColumn((player) => player.result?.charStats.join("/") ?? "-", {
      id: "characters",
      header: "characters",
      enableSorting: false,
      meta: {
        breakpoint: "md",
        cellMeta: {
          class: "whitespace-nowrap",
          title: "correct / incorrect / extra / missed",
        },
      },
    }),
    defineColumn((player) => getResultNote(player), {
      id: "note",
      header: "result",
      meta: { cellMeta: { class: "wrap-anywhere" } },
    }),
  ];
}
