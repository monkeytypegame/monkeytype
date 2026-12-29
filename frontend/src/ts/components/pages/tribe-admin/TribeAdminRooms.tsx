import { createColumnHelper } from "@tanstack/solid-table";
import { createMemo, JSXElement } from "solid-js";

import { getRoomStatus } from "../../../tribe/public-rooms";
import { AdminRoom, searchPlayers } from "../../../tribe/tribe-admin";
import { RoomColor } from "../../common/RoomColor";
import {
  DataTable,
  DataTableColumnDef,
  DataTableFeatures,
} from "../../common/table/DataTable";

type Row = Omit<AdminRoom, "players"> & {
  size: number;
  /** the players the search found */
  found: string;
};

const noWrap = { class: "whitespace-nowrap" };

/** The rooms as a table: a click on one opens it. */
export function TribeAdminRooms(props: {
  rooms: AdminRoom[];
  search: string;
  noRoomsText: string;
  onOpen: (roomId: string) => void;
}): JSXElement {
  const rows = createMemo(
    (): Row[] =>
      props.rooms.map(({ players, ...room }) => ({
        ...room,
        size: players.length,
        found:
          props.search.trim() === ""
            ? ""
            : searchPlayers(players, props.search)
                .map((it) => it.name)
                .join(", "),
      })),
    undefined,
    // a refresh without news keeps the rows, and with them a focused button
    { equals: (a, b) => JSON.stringify(a) === JSON.stringify(b) },
  );

  const defineColumn = createColumnHelper<DataTableFeatures, Row>().accessor;
  const columns: DataTableColumnDef<Row>[] = [
    defineColumn("id", {
      id: "color",
      header: "",
      enableSorting: false,
      cell: (info) => <RoomColor roomId={info.row.original.id} />,
      meta: { cellMeta: { class: "w-0 pr-0" } },
    }),
    defineColumn((room) => room.name.toLowerCase(), {
      id: "name",
      header: "name",
      cell: (info) => (
        <>
          {/* for the keyboard: its click is the row's */}
          <button
            type="button"
            class="m-0 bg-transparent p-0 text-left text-sm wrap-anywhere text-text hover:bg-transparent hover:text-text"
          >
            {info.row.original.name}
          </button>
          <div class="wrap-anywhere text-main">{info.row.original.found}</div>
        </>
      ),
    }),
    defineColumn("id", {
      id: "code",
      header: "code",
      meta: { breakpoint: "sm", cellMeta: noWrap },
    }),
    defineColumn(
      (room) =>
        room.type === "mm"
          ? "matchmaking"
          : room.isPrivate
            ? "private"
            : "public",
      {
        id: "type",
        header: "type",
        meta: { breakpoint: "sm", cellMeta: noWrap },
      },
    ),
    defineColumn((room) => getRoomStatus(room.state), {
      id: "status",
      header: "status",
      meta: { cellMeta: noWrap },
    }),
    defineColumn("size", {
      header: "players",
      sortDescFirst: true,
      meta: { breakpoint: "xs" },
    }),
  ];

  return (
    <DataTable
      id="tribeAdminRooms"
      columns={columns}
      data={rows()}
      bodyCellClass="text-xs"
      onRowClick={(room) => props.onOpen(room.id)}
      noDataRow={{ content: props.noRoomsText }}
    />
  );
}
