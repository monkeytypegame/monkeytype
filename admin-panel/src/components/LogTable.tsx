import type { AdminLogEntry } from "@monkeytype/contracts/admin";

import { JSXElement } from "solid-js";

import { formatValue } from "../lib/format";
import { DataTable } from "./DataTable";
import { Time } from "./Time";

export function LogTable(props: { logs: AdminLogEntry[] }): JSXElement {
  return (
    <DataTable
      rows={props.logs}
      empty="No logs."
      columns={[
        { name: "time", cell: (log) => <Time value={log.timestamp} /> },
        {
          name: "event",
          cell: (log) => (
            <span class={log.important ? "text-main" : ""}>{log.event}</span>
          ),
        },
        {
          name: "message",
          class: "min-w-64 text-xs wrap-anywhere",
          cell: (log) => formatValue(log.message),
        },
      ]}
    />
  );
}
