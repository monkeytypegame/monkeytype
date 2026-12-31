import { fireEvent, render, screen, waitFor } from "@solidjs/testing-library";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { updateTagsBatchMock } = vi.hoisted(() => ({
  updateTagsBatchMock: vi.fn(),
}));

vi.mock("../../../src/ts/collections/results", () => ({
  updateTagsBatch: updateTagsBatchMock,
}));

vi.mock("../../../src/ts/queries/tags", () => ({
  getTags: () => [
    { _id: "tagAll", name: "on all" },
    { _id: "tagSome", name: "on some" },
    { _id: "tagNone", name: "on none" },
  ],
}));

import { BatchEditResultTagsModal } from "../../../src/ts/components/modals/BatchEditResultTagsModal";
import { showBatchEditResultTagsModal } from "../../../src/ts/states/edit-result-tags";

describe("components/modals/BatchEditResultTagsModal.tsx", () => {
  const onSaved = vi.fn();

  beforeEach(() => {
    updateTagsBatchMock.mockReset().mockResolvedValue(undefined);
    onSaved.mockReset();

    // jsdom does not implement the dialog methods
    HTMLDialogElement.prototype.showModal = vi.fn();
    HTMLDialogElement.prototype.show = vi.fn();
    HTMLDialogElement.prototype.close = vi.fn();

    render(() => <BatchEditResultTagsModal />);
    showBatchEditResultTagsModal({
      results: [
        { _id: "r1", tags: ["tagAll", "tagSome"] },
        { _id: "r2", tags: ["tagAll"] },
      ],
      onSaved,
    });
  });

  function button(name: string): HTMLElement {
    return screen.getByText(name).closest("button") as HTMLElement;
  }

  function stateOf(name: string): string | null {
    return button(name).getAttribute("aria-label");
  }

  it("shows how many of the selected results have each tag", async () => {
    await screen.findByText("Edit tags of 2 results");
    expect(stateOf("on all")).toEqual("on all selected results");
    expect(stateOf("on some")).toEqual("on some of the selected results");
    expect(stateOf("on none")).toEqual("on none of the selected results");
  });

  it("cycles a mixed tag through all, none and back to mixed", async () => {
    await screen.findByText("on some");

    fireEvent.click(button("on some"));
    expect(stateOf("on some")).toEqual("on all selected results");
    fireEvent.click(button("on some"));
    expect(stateOf("on some")).toEqual("on none of the selected results");
    fireEvent.click(button("on some"));
    expect(stateOf("on some")).toEqual("on some of the selected results");
  });

  it("sends only the changed tags", async () => {
    await screen.findByText("on some");

    fireEvent.click(button("on none")); // add
    fireEvent.click(button("on all")); // remove
    fireEvent.click(screen.getByText("save"));

    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(updateTagsBatchMock).toHaveBeenCalledWith({
      resultIds: ["r1", "r2"],
      addTagIds: ["tagNone"],
      removeTagIds: ["tagAll"],
    });
  });

  it("does not save when nothing changed", async () => {
    await screen.findByText("on some");

    fireEvent.click(button("on some"));
    fireEvent.click(button("on some"));
    fireEvent.click(button("on some")); // back to mixed
    fireEvent.click(screen.getByText("save"));

    expect(updateTagsBatchMock).not.toHaveBeenCalled();
    expect(onSaved).not.toHaveBeenCalled();
  });
});
