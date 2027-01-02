import { Index, For, JSXElement, Match, Show, Switch } from "solid-js";

import { FormSchema, getDefaultValue } from "../lib/configuration";
import { Button } from "./Button";
import { Toggle } from "./Toggle";

/** An input for any value of the configuration, as its schema describes it. */
export function ConfigurationField(props: {
  schema: FormSchema;
  value: unknown;
  disabled: boolean;
  onChange: (value: unknown) => void;
}): JSXElement {
  const label = () => props.schema.label ?? "";
  const object = () => (props.value ?? {}) as Record<string, unknown>;
  const text = () => `${(props.value ?? "") as string | number}`;
  const list = () => (props.value ?? []) as unknown[];

  return (
    <Switch>
      <Match when={props.schema.type === "object"}>
        <fieldset class="grid min-w-0 gap-3 border-l-2 border-sub-alt pl-4">
          <legend class="float-left text-main">{label()}</legend>
          <For each={Object.entries(props.schema.fields ?? {})}>
            {([key, field]) => (
              <ConfigurationField
                schema={field}
                value={object()[key]}
                disabled={props.disabled}
                onChange={(value) =>
                  props.onChange({ ...object(), [key]: value })
                }
              />
            )}
          </For>
        </fieldset>
      </Match>
      <Match when={props.schema.type === "array"}>
        <div class="grid min-w-0 gap-2">
          <span class="text-sub">{label()}</span>
          <Index each={list()}>
            {(item, index) => (
              <div class="flex items-start gap-2">
                <div class="min-w-0 flex-1">
                  <ConfigurationField
                    schema={props.schema.items as FormSchema}
                    value={item()}
                    disabled={props.disabled}
                    onChange={(value) =>
                      props.onChange(list().with(index, value))
                    }
                  />
                </div>
                <Button
                  variant="text"
                  disabled={props.disabled}
                  fa={{ icon: "fa-trash", fixedWidth: true }}
                  balloon={{ text: "remove", position: "left" }}
                  onClick={() =>
                    props.onChange(list().filter((_, i) => i !== index))
                  }
                />
              </div>
            )}
          </Index>
          <Button
            class="w-max"
            disabled={props.disabled}
            fa={{ icon: "fa-plus" }}
            text="add"
            onClick={() =>
              props.onChange([
                ...list(),
                getDefaultValue(props.schema.items as FormSchema),
              ])
            }
          />
        </div>
      </Match>
      <Match when={props.schema.type === "boolean"}>
        <Toggle
          label={label()}
          hint={props.schema.hint}
          value={props.value === true}
          disabled={props.disabled}
          onChange={(value) => {
            if (value !== (props.value === true)) props.onChange(value);
          }}
        />
      </Match>
      <Match when={true}>
        <label class="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
          <span>
            {label()}
            <Show when={props.schema.hint}>
              <span class="block text-xs text-sub">{props.schema.hint}</span>
            </Show>
          </span>
          <input
            class="w-full sm:w-64"
            type={props.schema.type === "number" ? "number" : "text"}
            step="any"
            min={props.schema.min}
            disabled={props.disabled}
            value={text()}
            onChange={(event) => {
              const input = event.currentTarget;
              if (props.schema.type !== "number") {
                props.onChange(input.value);
              } else if (input.value !== "" && input.checkValidity()) {
                props.onChange(input.valueAsNumber);
              } else {
                input.value = text();
              }
            }}
          />
        </label>
      </Match>
    </Switch>
  );
}
