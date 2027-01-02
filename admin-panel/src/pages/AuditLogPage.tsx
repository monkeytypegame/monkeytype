import type { AuditEntry } from "@monkeytype/contracts/admin";

import { useNavigate } from "@tanstack/solid-router";
import { For, JSXElement, Show } from "solid-js";

import { Button } from "../components/Button";
import { openDialog } from "../components/Dialog";
import { LoadMore } from "../components/LoadMore";
import { Page } from "../components/Page";
import { Time } from "../components/Time";
import { api, load } from "../lib/api";
import { describeAction, formatValue } from "../lib/format";
import { loadMe } from "../lib/me";
import { queryClient, run } from "../lib/query";
import { getUndo } from "../lib/undo";

export function AuditLogPage(): JSXElement {
  return (
    <Page title="audit log" fa={{ icon: "fa-history" }}>
      <LoadMore
        pageSizes={[50]}
        load={async (offset) => load(api.getAuditLog({ query: { offset } }))}
      >
        {(entries, reload) => (
          <div class="grid gap-2">
            <For
              each={entries()}
              fallback={<div class="text-sub">Nothing happened yet.</div>}
            >
              {(entry) => <Entry entry={entry} reload={reload} />}
            </For>
          </div>
        )}
      </LoadMore>
    </Page>
  );
}

function Entry(props: { entry: AuditEntry; reload: () => void }): JSXElement {
  const navigate = useNavigate();
  const undo = () => getUndo(props.entry);

  const askToUndo = (request: NonNullable<ReturnType<typeof getUndo>>): void =>
    openDialog({
      title: `undo ${describeAction(props.entry.action)}`,
      text: props.entry.changes
        .map((it) => `${it.field}: back to ${formatValue(it.from)}`)
        .join("\n"),
      submit: "undo",
      onSubmit: async () => {
        const undone = await run(request());
        if (undone) {
          // could be their own
          if (props.entry.action === "setAdminLevel") await loadMe();
          void queryClient.invalidateQueries();
          props.reload();
        }
        return undone;
      },
    });

  return (
    <div class="flex flex-wrap items-start justify-between gap-4 rounded bg-sub-alt p-4">
      <div class="grid min-w-0 flex-1 basis-64 gap-1">
        <div class="wrap-anywhere">
          <span class="text-main">{props.entry.actor}</span>{" "}
          {describeAction(props.entry.action)}{" "}
          <Show
            when={props.entry.targetName}
            fallback={
              <span class="text-sub">{props.entry.target.join(", ")}</span>
            }
          >
            <Button
              variant="text"
              class="p-0 [--themable-button-text:var(--text-color)]"
              text={props.entry.targetName}
              onClick={() =>
                void navigate({
                  to: "/users/$uid",
                  params: { uid: props.entry.target[0] as string },
                })
              }
            />
          </Show>
          <Show when={!props.entry.success}>
            <span class="text-error"> failed</span>
          </Show>
        </div>
        <For each={props.entry.changes}>
          {(change) => (
            <div class="text-xs wrap-anywhere whitespace-pre-wrap">
              <span class="text-sub">{change.field}: </span>
              {[change.from, change.to]
                .filter((it) => it !== undefined)
                .map(formatValue)
                .join(" → ")}
            </div>
          )}
        </For>
        <div class="text-xs text-sub">
          <Time value={props.entry.timestamp} />
        </div>
      </div>
      <Show when={undo()}>
        {(request) => (
          <Button
            variant="text"
            fa={{ icon: "fa-undo" }}
            text="undo"
            onClick={() => askToUndo(request())}
          />
        )}
      </Show>
    </div>
  );
}
