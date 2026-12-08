import type { AnyFieldApi } from "@tanstack/solid-form";

import { Match, Switch, createSignal, onCleanup, onMount } from "solid-js";

import { Balloon } from "../Balloon";
import { Fa } from "../Fa";
import { LoadingCircle } from "../LoadingCircle";

export type FieldIndicatorProps = {
  field: AnyFieldApi;
  alwaysShow?: boolean;
};

export function FieldIndicator(props: FieldIndicatorProps) {
  // hasWarning/warnings are custom meta keys not selected into the
  // solid-form field signal, so keep a field store subscription for them
  const readWarningMeta = (): { hasWarning: boolean; warnings: string[] } => {
    // @ts-expect-error custom meta attributes
    const hasWarning = props.field.getMeta().hasWarning as boolean;
    // @ts-expect-error custom meta attributes
    const warnings = props.field.getMeta().warnings as string[];
    return { hasWarning, warnings };
  };
  const [warningMeta, setWarningMeta] = createSignal(readWarningMeta());
  const updateWarningMeta = (): void => {
    setWarningMeta(readWarningMeta());
  };
  onMount(() => {
    const subscription = props.field.store.subscribe(updateWarningMeta);
    onCleanup(subscription.unsubscribe);
  });

  const hasWarning = (): boolean => warningMeta().hasWarning;
  const getWarnings = (): string[] => warningMeta().warnings;
  return (
    <div class="col-start-1 row-start-1 mr-[0.40em] self-center justify-self-end">
      <Switch>
        <Match when={props.field.state.meta.isValidating}>
          <LoadingCircle />
        </Match>
        <Match
          when={
            props.field.state.meta.isTouched && !props.field.state.meta.isValid
          }
        >
          <Balloon
            position="left"
            length="large"
            text={props.field.state.meta.errors.join(", ")}
          >
            <Fa icon="fa-times" class="text-error" fixedWidth />
          </Balloon>
        </Match>
        <Match when={hasWarning()}>
          <Balloon
            position="left"
            length="large"
            text={getWarnings().join(", ")}
          >
            <Fa icon="fa-exclamation-triangle" class="text-main" />
          </Balloon>
        </Match>
        <Match
          when={
            props.field.state.meta.isValid &&
            (props.alwaysShow === true ||
              (props.field.state.meta.isTouched &&
                !props.field.state.meta.isDefaultValue))
          }
        >
          <Fa icon="fa-check" class="text-main" fixedWidth />
        </Match>
      </Switch>
    </div>
  );
}
