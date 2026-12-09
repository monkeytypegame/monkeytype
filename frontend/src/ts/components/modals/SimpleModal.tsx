import { typedEntries } from "@monkeytype/util/objects";
import { AnyFieldApi, createForm } from "@tanstack/solid-form";
import {
  Accessor,
  For,
  JSX,
  JSXElement,
  Match,
  Show,
  Switch,
  untrack,
} from "solid-js";
import { z, ZodFirstPartyTypeKind } from "zod";

import { hideLoaderBar, showLoaderBar } from "../../states/loader-bar";
import {
  addNotificationWithLevel,
  showErrorNotification,
  showNoticeNotification,
} from "../../states/notifications";
import {
  GenericSimpleModalInput,
  hideSimpleModal,
  InputsFromSchema,
  simpleModalConfig,
  SimpleModalInput,
} from "../../states/simple-modal";
import { cn } from "../../utils/cn";
import { getZodType, unwrapSchema } from "../../utils/zod";
import { AnimatedModal } from "../common/AnimatedModal";
import { Button } from "../common/Button";
import { Checkbox } from "../common/form/Checkbox";
import { InputField } from "../common/form/InputField";
import { SubmitButton } from "../common/form/SubmitButton";
import { TextareaField } from "../common/form/TextareaField";
import { fieldMandatory, fromSchema, handleResult } from "../common/form/utils";

type SyncValidator = (opts: {
  value: string | boolean;
}) => string | string[] | undefined;

type AsyncValidator = (opts: {
  value: string | boolean;
  fieldApi: AnyFieldApi;
}) => Promise<string | string[] | undefined>;

type SimpleModalValidators = {
  onChange?: SyncValidator;
  onChangeAsyncDebounceMs?: number;
  onChangeAsync?: AsyncValidator;
};

function getDefaultValues(
  // oxlint-disable-next-line typescript/no-explicit-any
  inputs: InputsFromSchema<any> | undefined,
): object {
  if (inputs === undefined || Object.keys(inputs).length === 0) {
    return {};
  }

  return Object.fromEntries(
    Object.entries(inputs).map(([key, input]) => [
      key,
      input.initVal ?? undefined,
    ]),
  );
}

function getValidators(
  input: GenericSimpleModalInput,
  schema: z.Schema,
): SimpleModalValidators | undefined {
  const required =
    !input.hidden && !schema.isOptional() && input.type !== "checkbox";
  const isValid = input.validation?.isValid;

  if (schema === undefined && isValid === undefined && !required) {
    return undefined;
  }

  const validators: SimpleModalValidators = {};
  const convert = convertFn(input, schema);

  if (schema !== undefined) {
    // oxlint-disable-next-line typescript/no-unsafe-argument
    validators.onChange = fromSchema(schema, {
      convert,
    });
  } else if (required) {
    validators.onChange = fieldMandatory();
  }

  if (isValid !== undefined) {
    validators.onChangeAsyncDebounceMs = input.validation?.debounceDelay ?? 100;
    validators.onChangeAsync = async ({ value, fieldApi }) => {
      const result = await isValid(String(value));
      if (result === true) {
        return undefined;
      }
      if (typeof result === "string") {
        return result;
      }
      return handleResult(fieldApi, [
        { type: "warning", message: result.warning },
      ]);
    };
  }

  return validators;
}

function FieldInput(props: {
  field: Accessor<AnyFieldApi>;
  input: GenericSimpleModalInput;
  schema: z.ZodTypeAny;
}): JSXElement {
  return (
    <Switch
      fallback={
        <InputField
          field={props.field}
          type={props.input.type}
          schema={props.schema}
          placeholder={props.input.placeholder}
          disabled={props.input.disabled}
          readOnly={
            "readOnly" in props.input
              ? (props.input as { readOnly?: boolean }).readOnly
              : undefined
          }
          clickToSelect={
            "clickToSelect" in props.input
              ? (props.input as { clickToSelect?: boolean }).clickToSelect
              : undefined
          }
          class={cn(
            {
              "w-full":
                props.input.type === "date" ||
                props.input.type === "datetime-local",
            },
            props.input.class,
          )}
          autocomplete="off"
        />
      }
    >
      <Match when={props.input.type === "checkbox"}>
        <Checkbox
          field={props.field}
          label={(props.input as { label: string }).label}
          disabled={props.input.disabled}
          class={props.input.class}
        />
      </Match>
      <Match when={props.input.type === "textarea"}>
        <TextareaField
          field={props.field}
          placeholder={props.input.placeholder}
          disabled={props.input.disabled}
          autocomplete="off"
        />
      </Match>
      <Match when={props.input.type === "range"}>
        <div class="flex items-center gap-2">
          <InputField
            field={props.field}
            type={props.input.type}
            schema={props.schema}
            class={cn(
              props.input.hidden && "hidden",
              "w-full",
              props.input.class,
            )}
            step={(props.input as { step?: number }).step}
            disabled={props.input.disabled}
          />
          <span class="text-sub">{props.field().state.value as string}</span>
        </div>
      </Match>
    </Switch>
  );
}

export function SimpleModal(): JSXElement {
  const config = simpleModalConfig;

  // untrack prevents tanstack's internal createComputed from
  // re-running api.update() when config changes, which would
  // cause a re-render cascade during the modal's show animation.
  const form = createForm(() => ({
    defaultValues: untrack(() => getDefaultValues(config()?.inputs)),
    onSubmit: async ({ value }) => {
      const schema = config()?.schema as z.Schema;
      // oxlint-disable-next-line typescript/no-explicit-any
      const inputs = config()?.inputs as InputsFromSchema<any>;
      const simpleConfig = config();
      if (simpleConfig === null) return;

      const converted = Object.fromEntries(
        Object.entries(value).map(([key, value]) => [
          key,
          // @ts-expect-error this is fine
          // oxlint-disable-next-line typescript/no-unsafe-member-access typescript/no-unsafe-argument
          convertFn(inputs[key], schema.shape[key])(value as string | boolean),
        ]),
      );

      showLoaderBar();
      try {
        const res = await simpleConfig.execFn(converted);
        hideLoaderBar();

        if (res.showNotification !== false) {
          addNotificationWithLevel(
            res.message,
            res.status,
            res.notificationOptions,
          );
        }

        if (res.status === "success" || res.alwaysHide) {
          hideSimpleModal();
          res.afterHide?.();
        }
      } catch (error) {
        console.error("Error executing simple modal function:", error);
        showErrorNotification("An unexpected error occurred", {
          error,
        });
        hideLoaderBar();
      }
    },
    onSubmitInvalid: () => {
      showNoticeNotification("Please fill in all fields");
    },
  }));

  const resetForm = (): void => {
    const defaults = getDefaultValues(config()?.inputs);
    form.update({ ...form.options, defaultValues: defaults });
    form.reset();
  };

  const getSchema = (key: string) =>
    // oxlint-disable-next-line typescript/no-unsafe-member-access
    config()?.schema?.shape[key] as z.ZodTypeAny;

  return (
    <AnimatedModal
      id="SimpleModal"
      title={config()?.title}
      focusFirstInput={config()?.focusFirstInput ?? true}
      beforeShow={resetForm}
      modalClass={cn("max-w-lg", config()?.class)}
    >
      <form
        class="grid gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          e.stopPropagation();
          void form.handleSubmit();
        }}
      >
        <Show when={config()?.text}>
          {(text) => (
            <div
              class={cn("text-text", config()?.textClass)}
              {...(config()?.textAllowHtml === true
                ? { innerHTML: text() }
                : { textContent: text() })}
            ></div>
          )}
        </Show>

        <Show when={Object.keys(config()?.inputs ?? {}).length > 0}>
          <div class="grid gap-2">
            <For each={typedEntries(config()?.inputs ?? {})}>
              {([key, input]) => {
                // simplify the type to prevent typescript error
                // typescript(TS2589): Type instantiation is excessively deep and possibly infinite.
                const Field = form.Field as (props: {
                  name: string;
                  validators: SimpleModalValidators | undefined;
                  children: (field: Accessor<AnyFieldApi>) => JSX.Element;
                }) => JSXElement;

                return (
                  <Show when={!input.hidden}>
                    <Field
                      name={key}
                      validators={getValidators(input, getSchema(key))}
                      children={(field) => (
                        <Show
                          when={
                            input.type !== "checkbox" &&
                            input.label !== undefined &&
                            input.label !== ""
                          }
                          fallback={
                            <FieldInput
                              field={field}
                              input={input}
                              schema={getSchema(key)}
                            />
                          }
                        >
                          <label class="grid w-full grid-cols-[1fr_2fr] items-center gap-2 text-sub">
                            <div>{input.label}</div>

                            <FieldInput
                              field={field}
                              input={input}
                              schema={getSchema(key)}
                            />
                          </label>
                        </Show>
                      )}
                    />
                  </Show>
                );
              }}
            </For>
          </div>
        </Show>

        <div class="flex gap-2">
          <Show when={config()?.buttonText !== undefined}>
            <SubmitButton
              form={form}
              variant="button"
              class="w-full"
              text={config()?.buttonText}
              skipUnchangedCheck={
                config()?.buttonAlwaysEnabled === true ||
                Object.keys(config()?.inputs ?? {}).length === 0
              }
            />
          </Show>
          <Show when={config()?.iconButton}>
            {(iconButton) => (
              <Button
                variant="button"
                fa={{ icon: iconButton().icon, fixedWidth: true }}
                balloon={{ text: iconButton().label, position: "up" }}
                onClick={() => iconButton().onClick()}
              />
            )}
          </Show>
        </div>
      </form>
    </AnimatedModal>
  );
}

/**
 * Creates a converter function that transforms raw user input
 * (typically a string or boolean from UI components)
 * into the correct runtime type expected by a given Zod schema.
 *
 * The returned function:
 *   - normalizes the raw value (string → number, string → boolean, etc.)
 *   - applies optional `input.preprocess`
 *   - validates the result using the provided Zod schema
 *   - returns the parsed value as type `T`
 *
 * @template T The final inferred type after Zod parsing.
 *
 * @param input - A SimpleModalInput<T> describing preprocessing behavior.
 * @param schema - A Zod schema whose type determines how the value is converted.
 *
 * @returns A function that accepts a raw value (string | boolean)
 *          and returns a validated value of type `T`.
 */
export function convertFn<T>(
  input: SimpleModalInput<T>,
  rawSchema: z.ZodTypeAny,
): (val: string | boolean) => T | undefined {
  const schema = unwrapSchema(rawSchema);
  const type = getZodType(schema);
  const preprocess = (raw: unknown): T => {
    const value = input.preprocess ? input.preprocess(raw as T) : raw;
    const parsed = schema.safeParse(value);
    if (!parsed.success) {
      return value as T;
    }

    return parsed.data as T;
  };

  switch (type) {
    case ZodFirstPartyTypeKind.ZodBoolean:
      return (val) => {
        if (val === null || val === undefined) return undefined;
        const bool =
          typeof val === "boolean" ? val : val === "true" || val === "1";
        return preprocess(bool);
      };

    case ZodFirstPartyTypeKind.ZodNumber:
      return (val) => {
        if (val === null || val === undefined) return undefined;
        const num = typeof val === "string" ? parseFloat(val) : Number(val);
        return preprocess(num);
      };

    case ZodFirstPartyTypeKind.ZodDate:
      return (val) => {
        if (val === null || val === undefined) return undefined;
        const date = new Date(val as string);
        return preprocess(date);
      };

    default:
      return (val) => preprocess(val);
  }
}
