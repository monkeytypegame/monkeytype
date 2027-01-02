import type { AdminUser } from "@monkeytype/contracts/admin";

import { Mode, PersonalBest } from "@monkeytype/schemas/shared";
import { createSignal, For, JSXElement, Show } from "solid-js";

import { Button } from "../../components/Button";
import { DataTable } from "../../components/DataTable";
import { openDialog } from "../../components/Dialog";
import { Time } from "../../components/Time";
import { api } from "../../lib/api";
import { can } from "../../lib/me";
import { run } from "../../lib/query";

type Entry = PersonalBest & { mode: Mode; mode2: string };

const MAIN_MODES: [Mode, string[]][] = [
  ["time", ["15", "30", "60", "120"]],
  ["words", ["10", "25", "50", "100"]],
];

export function PersonalBests(props: { user: AdminUser }): JSXElement {
  const [showAll, setShowAll] = createSignal(false);

  const all = (): Entry[] =>
    Object.entries(props.user.personalBests)
      .flatMap(([mode, byMode2]) =>
        Object.entries(byMode2 as Record<string, PersonalBest[]>).flatMap(
          ([mode2, bests]) =>
            bests.map((best) => ({ ...best, mode: mode as Mode, mode2 })),
        ),
      )
      .sort((a, b) => b.wpm - a.wpm);
  const best = (mode: Mode, mode2: string): Entry | undefined =>
    all().find((it) => it.mode === mode && it.mode2 === mode2);

  const remove = (entry: Entry): void => {
    const { mode, mode2, wpm, timestamp } = entry;
    openDialog({
      title: "delete personal best",
      text: `${mode} ${mode2}, ${wpm} wpm. This can't be undone.`,
      submit: "delete",
      danger: true,
      onSubmit: async () =>
        run(
          api.deletePersonalBest({
            params: { uid: props.user.uid },
            body: { mode, mode2: mode2, wpm, timestamp },
          }),
          [["getUser", props.user.uid]],
        ),
    });
  };

  return (
    <div class="grid min-w-0 gap-4">
      <For each={MAIN_MODES}>
        {([mode, mode2s]) => (
          <div class="grid grid-cols-2 gap-2 rounded bg-sub-alt p-4 text-center sm:grid-cols-4">
            <For each={mode2s}>
              {(mode2) => (
                <div>
                  <div class="text-xs text-sub">
                    {mode} {mode2}
                  </div>
                  <Show when={best(mode, mode2)} fallback="-">
                    {(it) => (
                      <>
                        <div class="text-2xl">{it().wpm}</div>
                        <div class="text-xs">{it().acc}%</div>
                      </>
                    )}
                  </Show>
                </div>
              )}
            </For>
          </div>
        )}
      </For>
      <Button
        text={showAll() ? "hide all" : `show all (${all().length})`}
        onClick={() => setShowAll(!showAll())}
      />
      <Show when={showAll()}>
        <DataTable
          rows={all()}
          empty="No personal bests."
          columns={[
            { name: "mode", cell: (it) => `${it.mode} ${it.mode2}` },
            { name: "wpm", cell: (it) => it.wpm },
            { name: "raw", cell: (it) => it.raw },
            { name: "acc", cell: (it) => `${it.acc}%` },
            { name: "con", cell: (it) => `${it.consistency}%` },
            { name: "language", cell: (it) => it.language },
            {
              name: "options",
              cell: (it) =>
                [
                  it.difficulty === "normal" ? "" : it.difficulty,
                  it.punctuation ? "punctuation" : "",
                  it.numbers ? "numbers" : "",
                  it.lazyMode ? "lazy" : "",
                ]
                  .filter((option) => option)
                  .join(", "),
            },
            { name: "date", cell: (it) => <Time value={it.timestamp} /> },
            {
              name: "",
              cell: (it) => (
                <Show when={can("deletePersonalBest")}>
                  <Button
                    variant="text"
                    fa={{ icon: "fa-trash", fixedWidth: true }}
                    balloon={{ text: "delete", position: "left" }}
                    onClick={() => remove(it)}
                  />
                </Show>
              ),
            },
          ]}
        />
      </Show>
    </div>
  );
}
