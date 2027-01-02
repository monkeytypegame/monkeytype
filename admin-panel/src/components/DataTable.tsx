import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@frontend/components/common/table/Table";
import { For, JSXElement, Show } from "solid-js";

export type Column<T> = {
  name: string;
  cell: (row: T) => JSXElement;
  class?: string;
  onHeaderClick?: () => void;
};

export function DataTable<T>(props: {
  rows: T[];
  columns: Column<T>[];
  empty: string;
}): JSXElement {
  return (
    <Show
      when={props.rows.length > 0}
      fallback={<div class="text-sub">{props.empty}</div>}
    >
      <div class="overflow-x-auto">
        <Table>
          <TableHeader>
            <TableRow>
              <For each={props.columns}>
                {(column) => (
                  <TableHead
                    class={`text-left whitespace-nowrap ${column.class ?? ""} ${column.onHeaderClick ? "cursor-pointer hover:text-text" : ""}`}
                    onClick={() => column.onHeaderClick?.()}
                  >
                    {column.name}
                  </TableHead>
                )}
              </For>
            </TableRow>
          </TableHeader>
          <TableBody>
            <For each={props.rows}>
              {(row) => (
                <TableRow>
                  <For each={props.columns}>
                    {(column) => (
                      <TableCell class={column.class}>
                        {column.cell(row)}
                      </TableCell>
                    )}
                  </For>
                </TableRow>
              )}
            </For>
          </TableBody>
        </Table>
      </div>
    </Show>
  );
}
