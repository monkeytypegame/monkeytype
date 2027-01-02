import { showErrorNotification } from "@frontend/states/notifications";
import {
  createSignal,
  For,
  JSXElement,
  Match,
  onMount,
  Show,
  Switch,
} from "solid-js";

import { Button } from "./Button";

type DialogField = {
  name: string;
  label: string;
  type?: "text" | "number" | "textarea" | "checkbox" | "select";
  options?: { value: string; text: string }[];
  value?: string;
  required?: boolean;
};

type DialogOptions = {
  title: string;
  text?: string;
  fields?: DialogField[];
  /** Shown below the fields, for what is filled in right now. */
  details?: (values: Record<string, string>) => JSXElement;
  submit: string;
  danger?: boolean;
  /** Gets the values by field name, a checked checkbox is "true". */
  onSubmit: (values: Record<string, string>) => Promise<boolean>;
};

const [getDialog, setDialog] = createSignal<DialogOptions | null>(null);

/** Closes when `onSubmit` returns true. */
export function openDialog(options: DialogOptions): void {
  setDialog(options);
}

export function closeDialog(): void {
  setDialog(null);
}

export function Dialog(): JSXElement {
  return (
    <Show when={getDialog()} keyed>
      {(options) => <DialogContent options={options} />}
    </Show>
  );
}

function DialogContent(props: { options: DialogOptions }): JSXElement {
  const [busy, setBusy] = createSignal(false);

  const [values, setValues] = createSignal<Record<string, string>>({});
  let form: HTMLFormElement | undefined;

  const readValues = (): Record<string, string> =>
    Object.fromEntries(
      [...new FormData(form).entries()].map(([key, value]) => [
        key,
        typeof value === "string" ? value : "",
      ]),
    );
  onMount(() => setValues(readValues()));

  const submit = async (event: SubmitEvent): Promise<void> => {
    event.preventDefault();
    const { options } = props;
    setBusy(true);
    try {
      const done = await options.onSubmit(readValues());
      // it can open another one
      if (done && getDialog() === options) closeDialog();
    } catch (error) {
      showErrorNotification("That didn't work", { error });
    } finally {
      setBusy(false);
    }
  };

  return (
    <dialog
      ref={(element) => queueMicrotask(() => element.showModal())}
      class="m-auto w-[min(40rem,calc(100vw-2rem))] overflow-hidden rounded-double bg-bg p-0 text-text backdrop:bg-[rgba(0,0,0,0.75)]"
      onClose={closeDialog}
    >
      <form
        ref={(element) => (form = element)}
        class="flex max-h-[90vh] flex-col"
        onInput={() => setValues(readValues())}
        onSubmit={(event) => void submit(event)}
      >
        <div class="grid min-h-0 gap-4 overflow-y-auto p-6 pb-4">
          <div class="text-2xl text-sub">{props.options.title}</div>
          <Show when={props.options.text}>
            <div class="wrap-anywhere whitespace-pre-wrap">
              {props.options.text}
            </div>
          </Show>
          <For each={props.options.fields}>
            {(field) => <Field field={field} />}
          </For>
          {props.options.details?.(values())}
        </div>
        {/* stays in view however long the rest is */}
        <div class="grid grid-cols-2 gap-2 p-6 pt-2">
          <Button text="cancel" onClick={closeDialog} />
          <Button
            type="submit"
            text={props.options.submit}
            danger={props.options.danger}
            active={!props.options.danger}
            disabled={busy()}
          />
        </div>
      </form>
    </dialog>
  );
}

function Field(props: { field: DialogField }): JSXElement {
  const common = () => ({
    name: props.field.name,
    required: props.field.required ?? true,
  });
  return (
    <label
      class={
        props.field.type === "checkbox"
          ? "flex items-center gap-2"
          : "grid gap-1"
      }
    >
      <span class="text-sub">{props.field.label}</span>
      <Switch
        fallback={
          <input
            type={props.field.type ?? "text"}
            value={props.field.value ?? ""}
            autocomplete="off"
            {...common()}
          />
        }
      >
        <Match when={props.field.type === "textarea"}>
          <textarea rows={5} {...common()}>
            {props.field.value ?? ""}
          </textarea>
        </Match>
        <Match when={props.field.type === "checkbox"}>
          <input
            type="checkbox"
            name={props.field.name}
            value="true"
            // oxlint-disable-next-line react/checked-requires-onchange-or-readonly -- read on submit
            checked={props.field.value === "true"}
          />
        </Match>
        <Match when={props.field.type === "select"}>
          <select class={SELECT_CLASS} {...common()}>
            <For each={props.field.options}>
              {(option) => (
                <option
                  value={option.value}
                  selected={option.value === props.field.value}
                >
                  {option.text}
                </option>
              )}
            </For>
          </select>
        </Match>
      </Switch>
    </label>
  );
}

export const SELECT_CLASS =
  "appearance-none rounded border-none bg-sub-alt p-2 text-text outline-none focus-visible:shadow-[0_0_0_0.1rem_var(--bg-color),0_0_0_0.2rem_var(--text-color)]";
