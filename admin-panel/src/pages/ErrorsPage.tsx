import type { ServerError } from "@monkeytype/contracts/admin";

import { createSignal, For, JSXElement, Show } from "solid-js";

import { Button } from "../components/Button";
import { Json } from "../components/Json";
import { LoadMore } from "../components/LoadMore";
import { Page } from "../components/Page";
import { Time } from "../components/Time";
import { api, load } from "../lib/api";

export function ErrorsPage(): JSXElement {
  return (
    <Page title="errors" fa={{ icon: "fa-bug" }}>
      <LoadMore
        pageSizes={[100]}
        load={async (offset) => load(api.getErrors({ query: { offset } }))}
      >
        {(errors) => <ErrorList errors={errors()} />}
      </LoadMore>
    </Page>
  );
}

function ErrorList(props: { errors: ServerError[] }): JSXElement {
  const [filter, setFilter] = createSignal("");
  const shown = () =>
    props.errors.filter((it) =>
      `${it._id} ${it.message} ${it.endpoint} ${it.uid}`
        .toLowerCase()
        .includes(filter().toLowerCase()),
    );

  return (
    <div class="grid min-w-0 gap-2">
      <input
        aria-label="filter"
        placeholder="filter the loaded errors by id, message, endpoint or uid"
        onInput={(event) => setFilter(event.currentTarget.value)}
      />
      <For each={shown()} fallback={<div class="text-sub">No errors.</div>}>
        {(error) => <ErrorCard error={error} />}
      </For>
    </div>
  );
}

function ErrorCard(props: { error: ServerError }): JSXElement {
  return (
    <details class="min-w-0 rounded bg-sub-alt p-4">
      <summary class="cursor-pointer wrap-anywhere">
        <span class="text-error">{props.error.status}</span>{" "}
        {props.error.message}
        <div class="flex flex-wrap gap-x-4 text-xs text-sub">
          <Time value={props.error.timestamp} />
          <span>
            {props.error.method} {props.error.endpoint?.split("?")[0]}
          </span>
        </div>
      </summary>
      <div class="flex flex-wrap items-center gap-4 text-xs text-sub">
        {props.error._id}
        <Show when={props.error.uid}>
          {(uid) => (
            <Button
              to="/users/$uid"
              params={{ uid: uid() }}
              variant="text"
              text="user"
            />
          )}
        </Show>
      </div>
      <Json value={props.error.stack ?? "No stack."} />
    </details>
  );
}
