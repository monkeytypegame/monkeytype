import AsyncContent from "@frontend/components/common/AsyncContent";
import { For, JSXElement, Show } from "solid-js";

import { api, load, psasApi } from "../lib/api";
import { run, useLoad } from "../lib/query";
import { Button } from "./Button";
import { openDialog } from "./Dialog";
import { PSA_LEVELS } from "./psas";
import { Time } from "./Time";

export function PsaList(): JSXElement {
  const psas = useLoad(
    () => ["psas"],
    async () => load(psasApi.get()),
  );

  return (
    <AsyncContent queries={{ psas }}>
      {({ psasData }) => (
        <div class="grid gap-2">
          <For
            each={psasData()}
            fallback={<div class="text-sub">No PSAs right now.</div>}
          >
            {(psa) => (
              <div class="flex items-center gap-4 rounded bg-sub-alt p-4">
                <div class="min-w-0 flex-1">
                  <div class="wrap-anywhere">{psa.message}</div>
                  <div class="flex flex-wrap gap-x-4 text-xs text-sub">
                    {PSA_LEVELS[
                      `${psa.level ?? 0}` as keyof typeof PSA_LEVELS
                    ] ?? "notice"}
                    <Show when={psa.sticky}>
                      <span>can&apos;t be dismissed</span>
                    </Show>
                    <Show when={psa.date}>
                      {(date) => <Time value={date()} />}
                    </Show>
                  </div>
                </div>
                <Button
                  variant="text"
                  fa={{ icon: "fa-trash", fixedWidth: true }}
                  balloon={{ text: "delete", position: "left" }}
                  onClick={() =>
                    openDialog({
                      title: "delete psa",
                      text: psa.message,
                      submit: "delete",
                      danger: true,
                      onSubmit: async () =>
                        run(api.deletePsa({ params: { id: psa._id } }), [
                          ["psas"],
                        ]),
                    })
                  }
                />
              </div>
            )}
          </For>
        </div>
      )}
    </AsyncContent>
  );
}
