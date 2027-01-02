import { LoadingCircle } from "@frontend/components/common/LoadingCircle";
import { showErrorNotification } from "@frontend/states/notifications";
import { Accessor, createSignal, For, JSXElement, Show } from "solid-js";

import { Button } from "./Button";

/** Loads pages by offset and shows them as one list. */
export function LoadMore<T>(props: {
  load: (offset: number, limit: number) => Promise<T[]>;
  /** How many rows a page has, several for a choice. */
  pageSizes: [number, ...number[]];
  children: (rows: Accessor<T[]>, reload: () => void) => JSXElement;
}): JSXElement {
  const [rows, setRows] = createSignal<T[] | null>(null);
  const [loading, setLoading] = createSignal(false);
  const [done, setDone] = createSignal(false);

  // pages from before a reload don't belong to the new list
  let reloads = 0;

  const loadPage = async (limit: number): Promise<void> => {
    const startedIn = reloads;
    setLoading(true);
    try {
      const page = await props.load(rows()?.length ?? 0, limit);
      if (startedIn !== reloads) return;
      setRows((it) => [...(it ?? []), ...page]);
      setDone(page.length < limit);
    } catch (error) {
      if (startedIn !== reloads) return;
      showErrorNotification("Could not load", { error });
    }
    setLoading(false);
  };
  const reload = (): void => {
    reloads++;
    setRows(null);
    setDone(false);
    void loadPage(props.pageSizes[0]);
  };
  reload();

  return (
    <div class="grid min-w-0 gap-4">
      <Show when={rows()}>{(it) => props.children(it, reload)}</Show>
      <Show when={loading()}>
        <LoadingCircle class="p-4 text-2xl" />
      </Show>
      <Show when={!loading() && !done()}>
        <div class="flex gap-2">
          <For each={props.pageSizes}>
            {(size) => (
              <Button
                class="flex-1"
                text={`load ${size} more`}
                onClick={() => void loadPage(size)}
              />
            )}
          </For>
        </div>
      </Show>
    </div>
  );
}
