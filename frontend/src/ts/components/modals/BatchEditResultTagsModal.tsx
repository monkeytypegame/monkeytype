import { createMemo, createSignal, For, JSXElement } from "solid-js";

import { updateTagsBatch } from "../../collections/results";
import { getTags } from "../../queries/tags";
import { getBatchSelection } from "../../states/edit-result-tags";
import { hideLoaderBar, showLoaderBar } from "../../states/loader-bar";
import { hideModal } from "../../states/modals";
import {
  showErrorNotification,
  showSuccessNotification,
} from "../../states/notifications";
import { createErrorMessage } from "../../utils/error";
import { AnimatedModal } from "../common/AnimatedModal";
import { Button } from "../common/Button";
import { FaProps } from "../common/Fa";

/** How many of the selected results have a tag */
type TagState = "all" | "some" | "none";

export function BatchEditResultTagsModal(): JSXElement {
  const [changes, setChanges] = createSignal<Map<string, TagState>>(new Map());

  const initialStates = createMemo(() => {
    const results = getBatchSelection()?.results ?? [];
    return new Map(
      getTags().map((tag) => {
        const count = results.filter((result) =>
          (result.tags ?? []).includes(tag._id),
        ).length;
        const state: TagState =
          count === 0 ? "none" : count === results.length ? "all" : "some";
        return [tag._id, state];
      }),
    );
  });

  const stateOf = (tagId: string): TagState =>
    changes().get(tagId) ?? initialStates().get(tagId) ?? "none";

  // a mixed tag cycles back to mixed, so it can be left untouched again
  const toggle = (tagId: string): void => {
    const initial = initialStates().get(tagId) ?? "none";
    const current = stateOf(tagId);
    const next: TagState =
      current === "all"
        ? "none"
        : current === "none" && initial === "some"
          ? "some"
          : "all";
    const updated = new Map(changes());
    if (next === initial) {
      updated.delete(tagId);
    } else {
      updated.set(tagId, next);
    }
    setChanges(updated);
  };

  const save = (): void => {
    const selection = getBatchSelection();
    if (selection === null) return;

    const addTagIds: string[] = [];
    const removeTagIds: string[] = [];
    for (const [tagId, state] of changes()) {
      if (state === "all") addTagIds.push(tagId);
      if (state === "none") removeTagIds.push(tagId);
    }

    if (addTagIds.length === 0 && removeTagIds.length === 0) {
      hideModal("BatchEditResultTags");
      return;
    }

    showLoaderBar();
    void updateTagsBatch({
      resultIds: selection.results.map((it) => it._id),
      addTagIds,
      removeTagIds,
    })
      .then(() => {
        showSuccessNotification("Tags updated", { durationMs: 2000 });
        selection.onSaved?.();
      })
      .catch((e: unknown) => {
        showErrorNotification(createErrorMessage(e, "Failed to update tags"));
      })
      .finally(() => {
        hideLoaderBar();
        hideModal("BatchEditResultTags");
      });
  };

  return (
    <AnimatedModal
      id="BatchEditResultTags"
      title={`Edit tags of ${getBatchSelection()?.results.length ?? 0} results`}
      modalClass="max-w-xl"
      beforeShow={() => {
        setChanges(new Map<string, TagState>());
      }}
    >
      <div class="text-sub">
        Tags you leave unchanged stay as they are on each result.
      </div>
      <div class="grid grid-cols-[repeat(auto-fit,minmax(10rem,1fr))] gap-2">
        <For each={getTags()}>
          {(tag) => (
            <Button
              text={tag.name}
              class="w-full"
              fa={stateIcon(stateOf(tag._id))}
              active={stateOf(tag._id) === "all"}
              balloon={{
                text:
                  stateOf(tag._id) === "some"
                    ? "on some of the selected results"
                    : stateOf(tag._id) === "all"
                      ? "on all selected results"
                      : "on none of the selected results",
              }}
              onClick={() => toggle(tag._id)}
            />
          )}
        </For>
      </div>
      <Button class="w-full" text="save" onClick={save} />
    </AnimatedModal>
  );
}

function stateIcon(state: TagState): FaProps {
  if (state === "all") return { icon: "fa-check-square", fixedWidth: true };
  if (state === "some") return { icon: "fa-minus-square", fixedWidth: true };
  return { variant: "regular", icon: "fa-square", fixedWidth: true };
}
