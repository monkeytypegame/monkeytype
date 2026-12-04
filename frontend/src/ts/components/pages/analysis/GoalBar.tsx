import type { GoalKind } from "@monkeytype/analysis";

import { createSignal, For, JSXElement, Show } from "solid-js";

import {
  buildGoalInputFromTestContext,
  createGoal,
  deleteGoal,
  formatGoalModeShort,
  formatLanguageLabel,
  getActiveGoalId,
  getGoals,
  setActiveGoalId,
  updateGoal,
  type LocalGoal,
} from "../../../analysis/goals";
import { getConfig } from "../../../config/store";
import { cn } from "../../../utils/cn";
import * as Misc from "../../../utils/misc";
import { Button } from "../../common/Button";
import { Fa } from "../../common/Fa";

type GoalBarProps = {
  totalLogs: number;
  countsByGoal: Record<string, number>;
};

type GoalFormState = {
  label: string;
  mode: string;
  mode2: string;
  language: string;
  targetWpm: string;
  kind: GoalKind;
  layout: string;
  punctuation: boolean;
  numbers: boolean;
};

function emptyFormState(): GoalFormState {
  return {
    label: "",
    mode: "words",
    mode2: "10",
    language: "english",
    targetWpm: "200",
    kind: "peak",
    layout: "qwerty",
    punctuation: false,
    numbers: false,
  };
}

function goalToFormState(goal: LocalGoal): GoalFormState {
  return {
    label: goal.label,
    mode: goal.mode,
    mode2: String(goal.mode2),
    language: goal.language,
    targetWpm: goal.targetWpm !== undefined ? String(goal.targetWpm) : "",
    kind: goal.kind,
    layout: goal.layout ?? "qwerty",
    punctuation: Boolean(goal.punctuation),
    numbers: Boolean(goal.numbers),
  };
}

export function GoalBar(props: GoalBarProps): JSXElement {
  const [editorMode, setEditorMode] = createSignal<
    "closed" | "create" | "edit"
  >("closed");
  const [editingGoalId, setEditingGoalId] = createSignal<string | null>(null);
  const [form, setForm] = createSignal<GoalFormState>(emptyFormState());
  const [confirmDeleteId, setConfirmDeleteId] = createSignal<string | null>(
    null,
  );

  const openCreate = (): void => {
    setEditingGoalId(null);
    setForm(emptyFormState());
    setEditorMode("create");
  };

  const openEdit = (goal: LocalGoal): void => {
    setEditingGoalId(goal.id);
    setForm(goalToFormState(goal));
    setEditorMode("edit");
  };

  const closeEditor = (): void => {
    setEditorMode("closed");
    setEditingGoalId(null);
  };

  const handleAddFromCurrentSettings = (): void => {
    const mode2 = Misc.getMode2(getConfig, null);
    const input = buildGoalInputFromTestContext({
      mode: getConfig.mode,
      mode2,
      language: getConfig.language,
      punctuation: getConfig.punctuation,
      numbers: getConfig.numbers,
      layout: getConfig.layout,
    });
    createGoal(input, { activate: true });
    closeEditor();
  };

  const handleSubmit = (e: SubmitEvent): void => {
    e.preventDefault();
    const current = form();
    const parsedWpm =
      current.targetWpm.trim() !== "" ? Number(current.targetWpm) : undefined;
    const validTargetWpm =
      parsedWpm !== undefined && Number.isFinite(parsedWpm) && parsedWpm > 0
        ? parsedWpm
        : undefined;

    const payload = {
      label: current.label,
      mode: current.mode,
      mode2: current.mode2,
      language: current.language,
      targetWpm: validTargetWpm,
      kind: current.kind,
      layout: current.layout,
      punctuation: current.punctuation,
      numbers: current.numbers,
    };

    const editId = editingGoalId();
    if (editorMode() === "edit" && editId !== null) {
      updateGoal(editId, payload);
    } else {
      createGoal(payload, { activate: true });
    }
    closeEditor();
  };

  const updateField = <K extends keyof GoalFormState>(
    key: K,
    value: GoalFormState[K],
  ): void => {
    setForm((prev) => ({ ...prev, [key]: value }));
  };

  return (
    <section class="flex flex-col gap-3 rounded bg-sub-alt p-4">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <div class="flex items-center gap-2 text-sm text-sub">
          <Fa icon="fa-bullseye" fixedWidth />
          <span class="font-medium text-text">Goals</span>
          <span class="text-xs text-sub">
            Select a goal for WPM-gain attribution or inspect all local logs
          </span>
        </div>
        <div class="flex flex-wrap items-center gap-2">
          <Button
            variant="button"
            class="bg-bg px-3 py-1.5 text-xs"
            fa={{ icon: "fa-plus", fixedWidth: true }}
            text="Add from current test"
            onClick={handleAddFromCurrentSettings}
          />
          <Button
            variant="button"
            class="bg-bg px-3 py-1.5 text-xs"
            fa={{ icon: "fa-edit", fixedWidth: true }}
            text={editorMode() === "closed" ? "New goal" : "Close form"}
            onClick={() =>
              editorMode() === "closed" ? openCreate() : closeEditor()
            }
          />
        </div>
      </div>

      <div class="flex flex-wrap items-center gap-2">
        <button
          type="button"
          class={cn(
            "inline-flex cursor-pointer items-center gap-2 rounded px-3 py-1.5 text-xs transition-colors",
            getActiveGoalId() === null
              ? "bg-main text-bg"
              : "bg-bg text-sub hover:text-text",
          )}
          onClick={() => setActiveGoalId(null)}
        >
          <span>All logs</span>
          <span
            class={cn(
              "rounded px-1.5 py-0.5 text-[0.7rem]",
              getActiveGoalId() === null
                ? "bg-bg/20 text-bg"
                : "bg-sub-alt text-sub",
            )}
          >
            {props.totalLogs}
          </span>
        </button>

        <For each={getGoals()}>
          {(goal) => {
            const isActive = (): boolean => getActiveGoalId() === goal.id;
            const count = (): number => props.countsByGoal[goal.id] ?? 0;

            return (
              <div
                class={cn(
                  "inline-flex items-center rounded transition-colors",
                  isActive() ? "bg-main text-bg" : "bg-bg text-text",
                )}
              >
                <button
                  type="button"
                  class={cn(
                    "inline-flex cursor-pointer items-center gap-2 px-3 py-1.5 text-xs",
                    isActive() ? "text-bg" : "text-text hover:text-main",
                  )}
                  onClick={() => setActiveGoalId(goal.id)}
                >
                  <span class="font-medium">{goal.label}</span>
                  <span
                    class={cn(
                      "rounded px-1.5 py-0.5 text-[0.7rem] uppercase",
                      isActive() ? "bg-bg/20 text-bg" : "bg-sub-alt text-sub",
                    )}
                  >
                    {goal.kind}
                  </span>
                  <span
                    class={cn(
                      "rounded px-1.5 py-0.5 text-[0.7rem]",
                      isActive() ? "bg-bg/20 text-bg" : "bg-sub-alt text-sub",
                    )}
                  >
                    {count()}
                  </span>
                </button>
                <button
                  type="button"
                  aria-label={`Edit ${goal.label}`}
                  class={cn(
                    "cursor-pointer px-1.5 py-1.5 text-xs opacity-70 transition-opacity hover:opacity-100",
                    isActive() ? "text-bg" : "text-sub hover:text-text",
                  )}
                  onClick={() => openEdit(goal)}
                >
                  <Fa icon="fa-edit" fixedWidth />
                </button>
                <Show
                  when={confirmDeleteId() === goal.id}
                  fallback={
                    <button
                      type="button"
                      aria-label={`Delete ${goal.label}`}
                      class={cn(
                        "cursor-pointer py-1.5 pr-2 pl-1 text-xs opacity-70 transition-opacity hover:opacity-100",
                        isActive() ? "text-bg" : "text-sub hover:text-error",
                      )}
                      onClick={() => setConfirmDeleteId(goal.id)}
                    >
                      <Fa icon="fa-times" fixedWidth />
                    </button>
                  }
                >
                  <button
                    type="button"
                    class="cursor-pointer bg-error px-2 py-1.5 text-[0.7rem] text-bg"
                    onClick={() => {
                      deleteGoal(goal.id);
                      setConfirmDeleteId(null);
                      if (editingGoalId() === goal.id) closeEditor();
                    }}
                  >
                    Delete?
                  </button>
                  <button
                    type="button"
                    class={cn(
                      "cursor-pointer px-1.5 py-1.5 text-[0.7rem]",
                      isActive() ? "text-bg" : "text-sub",
                    )}
                    onClick={() => setConfirmDeleteId(null)}
                  >
                    No
                  </button>
                </Show>
              </div>
            );
          }}
        </For>
      </div>

      <Show when={getGoals().find((g) => g.id === getActiveGoalId())}>
        {(goal) => (
          <div class="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-sub">
            <span>
              Target:{" "}
              <span class="text-text">
                {formatGoalModeShort(goal().mode, goal().mode2)}{" "}
                {formatLanguageLabel(goal().language)}
              </span>
            </span>
            <Show when={goal().targetWpm !== undefined}>
              <span>
                Goal WPM: <span class="text-main">{goal().targetWpm} WPM</span>
              </span>
            </Show>
            <span>
              Kind: <span class="text-text">{goal().kind}</span>
            </span>
            <Show when={goal().layout !== undefined}>
              <span>
                Layout: <span class="text-text">{goal().layout}</span>
              </span>
            </Show>
            <Show
              when={(goal().punctuation ?? false) || (goal().numbers ?? false)}
            >
              <span>
                Modifiers:{" "}
                <span class="text-text">
                  {[
                    goal().punctuation === true ? "punctuation" : null,
                    goal().numbers === true ? "numbers" : null,
                  ]
                    .filter(Boolean)
                    .join(", ")}
                </span>
              </span>
            </Show>
          </div>
        )}
      </Show>

      <Show when={editorMode() !== "closed"}>
        <form
          onSubmit={handleSubmit}
          class="grid grid-cols-1 gap-3 rounded bg-bg p-3 text-xs md:grid-cols-3"
        >
          <label class="flex flex-col gap-1 md:col-span-2">
            <span class="text-sub">Label (leave blank to auto-generate)</span>
            <input
              type="text"
              class="rounded bg-sub-alt px-2.5 py-1.5 text-text outline-none focus:ring-1 focus:ring-main"
              placeholder="e.g. 10w English — 300 WPM Peak PB"
              value={form().label}
              onInput={(e) => updateField("label", e.currentTarget.value)}
            />
          </label>

          <label class="flex flex-col gap-1">
            <span class="text-sub">Kind</span>
            <select
              class="rounded bg-sub-alt px-2.5 py-1.5 text-text outline-none focus:ring-1 focus:ring-main"
              value={form().kind}
              onChange={(e) =>
                updateField(
                  "kind",
                  e.currentTarget.value === "sustained" ? "sustained" : "peak",
                )
              }
            >
              <option value="peak">peak (PB)</option>
              <option value="sustained">sustained</option>
            </select>
          </label>

          <label class="flex flex-col gap-1">
            <span class="text-sub">Mode</span>
            <select
              class="rounded bg-sub-alt px-2.5 py-1.5 text-text outline-none focus:ring-1 focus:ring-main"
              value={form().mode}
              onChange={(e) => updateField("mode", e.currentTarget.value)}
            >
              <option value="words">words</option>
              <option value="time">time</option>
              <option value="quote">quote</option>
              <option value="custom">custom</option>
            </select>
          </label>

          <label class="flex flex-col gap-1">
            <span class="text-sub">Mode value (e.g. 10, 60, custom)</span>
            <input
              type="text"
              class="rounded bg-sub-alt px-2.5 py-1.5 text-text outline-none focus:ring-1 focus:ring-main"
              value={form().mode2}
              onInput={(e) => updateField("mode2", e.currentTarget.value)}
            />
          </label>

          <label class="flex flex-col gap-1">
            <span class="text-sub">Language</span>
            <input
              type="text"
              class="rounded bg-sub-alt px-2.5 py-1.5 text-text outline-none focus:ring-1 focus:ring-main"
              placeholder="english"
              value={form().language}
              onInput={(e) => updateField("language", e.currentTarget.value)}
            />
          </label>

          <label class="flex flex-col gap-1">
            <span class="text-sub">Target WPM (optional)</span>
            <input
              type="number"
              min="1"
              max="500"
              class="rounded bg-sub-alt px-2.5 py-1.5 text-text outline-none focus:ring-1 focus:ring-main"
              placeholder="250"
              value={form().targetWpm}
              onInput={(e) => updateField("targetWpm", e.currentTarget.value)}
            />
          </label>

          <label class="flex flex-col gap-1">
            <span class="text-sub">Layout</span>
            <input
              type="text"
              class="rounded bg-sub-alt px-2.5 py-1.5 text-text outline-none focus:ring-1 focus:ring-main"
              placeholder="qwerty"
              value={form().layout}
              onInput={(e) => updateField("layout", e.currentTarget.value)}
            />
          </label>

          <div class="flex items-end gap-4 pb-1">
            <label class="inline-flex cursor-pointer items-center gap-1.5 text-sub">
              <input
                type="checkbox"
                checked={form().punctuation}
                onChange={(e) =>
                  updateField("punctuation", e.currentTarget.checked)
                }
              />
              <span>Punctuation</span>
            </label>
            <label class="inline-flex cursor-pointer items-center gap-1.5 text-sub">
              <input
                type="checkbox"
                checked={form().numbers}
                onChange={(e) =>
                  updateField("numbers", e.currentTarget.checked)
                }
              />
              <span>Numbers</span>
            </label>
          </div>

          <div class="flex justify-end gap-2 md:col-span-3">
            <Button
              variant="text"
              class="px-3 py-1.5 text-xs"
              text="Cancel"
              onClick={closeEditor}
            />
            <Button
              type="submit"
              variant="button"
              active={true}
              class="px-4 py-1.5 text-xs"
              text={editorMode() === "edit" ? "Save changes" : "Create goal"}
            />
          </div>
        </form>
      </Show>
    </section>
  );
}
