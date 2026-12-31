import { Result } from "@monkeytype/schemas/results";
import { Mode } from "@monkeytype/schemas/shared";
import { createSignal } from "solid-js";
import { showModal } from "./modals";
import { showErrorNotification } from "./notifications";

type IdAndTags = Pick<Result<Mode>, "_id" | "tags"> & { source?: "resultPage" };
const [getSelectedResult, setSelectedResult] = createSignal<IdAndTags | null>(
  null,
);

export { getSelectedResult };

export function showEditResultTagsModal(options: IdAndTags): void {
  if (options._id === "") {
    showErrorNotification(
      "Failed to show edit result tags modal: result id is empty",
    );
    return;
  }
  setSelectedResult(options);
  showModal("EditResultTags");
}

type BatchSelection = {
  results: IdAndTags[];
  /** called after the tags were saved */
  onSaved?: () => void;
};
const [getBatchSelection, setBatchSelection] =
  createSignal<BatchSelection | null>(null);

export { getBatchSelection };

export function showBatchEditResultTagsModal(selection: BatchSelection): void {
  if (selection.results.length === 0) {
    showErrorNotification("Select at least one result to edit its tags");
    return;
  }
  setBatchSelection(selection);
  showModal("BatchEditResultTags");
}
