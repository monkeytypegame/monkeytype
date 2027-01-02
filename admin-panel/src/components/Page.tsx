import { FaProps } from "@frontend/components/common/Fa";
import { H2 } from "@frontend/components/common/Headers";
import { JSXElement, ParentProps, Show } from "solid-js";

/** A page's title, with its main actions next to it. */
export function Page(
  props: ParentProps<{ title: string; fa: FaProps; actions?: JSXElement }>,
): JSXElement {
  return (
    <div class="grid min-w-0 content-start gap-6">
      <div class="flex flex-wrap items-center justify-between gap-4">
        <H2 text={props.title} fa={props.fa} class="pb-0 text-3xl" />
        <Show when={props.actions}>
          <div class="flex flex-wrap gap-2">{props.actions}</div>
        </Show>
      </div>
      {props.children}
    </div>
  );
}
