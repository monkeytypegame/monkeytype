import AsyncContent from "@frontend/components/common/AsyncContent";
import { createMemo, createSignal, For, JSXElement, Show } from "solid-js";

import { Button } from "../components/Button";
import { ConfigurationField } from "../components/ConfigurationField";
import { openDialog } from "../components/Dialog";
import { Page } from "../components/Page";
import { api, load } from "../lib/api";
import {
  buildPatch,
  FormSchema,
  getChanges,
  searchSchema,
} from "../lib/configuration";
import { formatValue } from "../lib/format";
import { can } from "../lib/me";
import { run, useLoad } from "../lib/query";

export function ConfigurationPage(): JSXElement {
  const [getSearch, setSearch] = createSignal("");
  const configuration = useLoad(
    () => ["getConfiguration"],
    async () => load(api.getConfiguration()),
  );
  const schema = useLoad(
    () => ["getConfigurationSchema"],
    async () => (await load(api.getConfigurationSchema())) as FormSchema,
  );

  return (
    <Page title="configuration" fa={{ icon: "fa-cog" }}>
      <input
        type="search"
        aria-label="search"
        placeholder="search settings"
        class="w-full"
        autocomplete="off"
        value={getSearch()}
        onInput={(event) => setSearch(event.currentTarget.value)}
      />
      <AsyncContent queries={{ configuration, schema }}>
        {({ configurationData, schemaData }) => (
          // starts over with what the server has after saving
          <Show when={configurationData()} keyed>
            {(saved) => (
              <Form saved={saved} schema={schemaData()} search={getSearch()} />
            )}
          </Show>
        )}
      </AsyncContent>
    </Page>
  );
}

function Form(props: {
  saved: object;
  schema: FormSchema;
  search: string;
}): JSXElement {
  // oxlint-disable-next-line solid/reactivity remounts with new values
  const [draft, setDraft] = createSignal(props.saved);
  const changes = createMemo(() => getChanges(props.saved, draft()));

  // changes to fields that aren't shown are kept
  const fields = createMemo(() =>
    Object.entries(
      searchSchema(props.schema, props.search.trim())?.fields ?? {},
    ),
  );

  const save = (): void =>
    openDialog({
      title: "change the live configuration",
      text: changes()
        .map(
          ({ field, from, to }) =>
            `${field}: ${formatValue(from)} → ${formatValue(to)}`,
        )
        .join("\n"),
      submit: "save",
      onSubmit: async () =>
        run(
          api.updateConfiguration({
            body: {
              configuration: buildPatch(
                changes().map((it) => [it.field, it.to]),
              ),
            },
          }),
          [["getConfiguration"]],
        ),
    });

  return (
    <div class="grid gap-6">
      <For
        each={fields()}
        fallback={<div class="text-sub">No setting found.</div>}
      >
        {([key, field]) => (
          <ConfigurationField
            schema={field}
            value={(draft() as Record<string, unknown>)[key]}
            disabled={!can("updateConfiguration")}
            onChange={(value) => setDraft((it) => ({ ...it, [key]: value }))}
          />
        )}
      </For>
      <Show when={changes().length > 0}>
        <div class="sticky bottom-4 flex items-center justify-between gap-4 rounded border-2 border-main bg-bg p-4">
          {changes().length} unsaved
          <div class="flex gap-2">
            <Button text="discard" onClick={() => setDraft(props.saved)} />
            <Button active text="save" onClick={save} />
          </div>
        </div>
      </Show>
    </div>
  );
}
