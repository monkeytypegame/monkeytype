import { For, JSXElement, Show } from "solid-js";

/** A list of names and values, without the ones that are missing. */
export function Details(props: {
  items: [name: string, value: JSXElement][];
}): JSXElement {
  const isPresent = (value: JSXElement): boolean =>
    value !== undefined && value !== null && value !== "" && value !== false;
  return (
    <dl class="grid grid-cols-2 gap-4 sm:grid-cols-[repeat(auto-fill,minmax(14rem,1fr))]">
      <For each={props.items}>
        {([name, value]) => (
          <Show when={isPresent(value)}>
            <div class="min-w-0">
              <dt class="text-xs text-sub">{name}</dt>
              <dd class="wrap-anywhere [&_span]:whitespace-normal">{value}</dd>
            </div>
          </Show>
        )}
      </For>
    </dl>
  );
}
