import { fireEvent, render, screen, waitFor } from "@solidjs/testing-library";
import { beforeEach, describe, expect, it, vi } from "vitest";

import englishLanguage from "../../../static/languages/english.json";
import qwertyLayout from "../../../static/layouts/qwerty.json";

const restartTestMock = vi.fn();

vi.mock("../../../src/ts/test/test-logic", () => ({
  restartTest: restartTestMock,
}));

const mockQuotes = {
  language: "english",
  groups: [
    [0, 100],
    [101, 300],
    [301, 600],
    [601, 9999],
  ],
  quotes: [
    {
      id: 1,
      text: "Short quote sample text",
      source: "Author One",
      length: 23,
    },
    {
      id: 2,
      text: "Another quote sample that is somewhat longer than the first quote",
      source: "Author Two",
      length: 65,
    },
  ],
};

vi.stubGlobal(
  "fetch",
  vi.fn(async (input: string) => {
    const body =
      input === "/layouts/qwerty.json"
        ? qwertyLayout
        : input === "/languages/english.json"
          ? englishLanguage
          : input === "quotes/english.json" || input === "/quotes/english.json"
            ? mockQuotes
            : undefined;
    if (body === undefined) {
      throw new Error(`unexpected fetch: ${input}`);
    }
    return new Response(JSON.stringify(body), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  }),
);

describe("components/modals/QuoteSearchModal.tsx", () => {
  let QuoteSearchModal: (typeof import("../../../src/ts/components/modals/QuoteSearchModal"))["QuoteSearchModal"];
  let SimpleModal: (typeof import("../../../src/ts/components/modals/SimpleModal"))["SimpleModal"];
  let modals: typeof import("../../../src/ts/states/modals");
  let testState: typeof import("../../../src/ts/states/test");

  beforeEach(async () => {
    localStorage.clear();
    vi.resetModules();
    restartTestMock.mockReset();

    HTMLDialogElement.prototype.showModal = vi.fn(function (
      this: HTMLDialogElement,
    ) {
      this.setAttribute("open", "");
    });
    HTMLDialogElement.prototype.show = vi.fn(function (
      this: HTMLDialogElement,
    ) {
      this.setAttribute("open", "");
    });
    HTMLDialogElement.prototype.close = vi.fn(function (
      this: HTMLDialogElement,
    ) {
      this.removeAttribute("open");
    });

    const [qsModal, simpleModal, modalsMod, testMod] = await Promise.all([
      import("../../../src/ts/components/modals/QuoteSearchModal"),
      import("../../../src/ts/components/modals/SimpleModal"),
      import("../../../src/ts/states/modals"),
      import("../../../src/ts/states/test"),
    ]);

    QuoteSearchModal = qsModal.QuoteSearchModal;
    SimpleModal = simpleModal.SimpleModal;
    modals = modalsMod;
    testState = testMod;
  }, 30000);

  it("renders quote selection items as accessible buttons without nested buttons", async () => {
    render(() => <QuoteSearchModal />);
    modals.showModal("QuoteSearch");

    const quoteButton = await screen.findByRole("button", {
      name: /Short quote sample text/i,
    });
    expect(quoteButton).toBeInTheDocument();
    expect(quoteButton.querySelector("button")).toBeNull();

    fireEvent.click(quoteButton);
    expect(testState.getSelectedQuoteId()).toBe(1);
    expect(restartTestMock).toHaveBeenCalledTimes(1);
  });

  it("clears the custom length filter when the min/max prompt is canceled", async () => {
    const { container } = render(() => (
      <>
        <QuoteSearchModal />
        <SimpleModal />
      </>
    ));
    modals.showModal("QuoteSearch");

    await screen.findByText("1 - 2 of 2");

    // Trigger selecting "custom" ("4") via SlimSelect's underlying <select>
    const select = container.querySelector("select") as HTMLSelectElement;
    const customOption = Array.from(select.options).find(
      (opt) => opt.value === "4",
    );
    expect(customOption).toBeDefined();
    if (customOption !== undefined) {
      customOption.selected = true;
    }
    fireEvent.change(select);

    // Wait for SimpleModal prompt to become active, then cancel it
    await waitFor(() => {
      expect(
        screen.getByText("Enter minimum and maximum number of words"),
      ).toBeInTheDocument();
    });

    modals.hideModal("SimpleModal");

    await waitFor(() => {
      expect(screen.getByText("1 - 2 of 2")).toBeInTheDocument();
    });
  });

  it("rejects inverted min > max range in custom length filter", async () => {
    const { container } = render(() => (
      <>
        <QuoteSearchModal />
        <SimpleModal />
      </>
    ));
    modals.showModal("QuoteSearch");
    await screen.findByText("1 - 2 of 2");

    const select = container.querySelector("select") as HTMLSelectElement;
    const customOption = Array.from(select.options).find(
      (opt) => opt.value === "4",
    );
    if (customOption !== undefined) {
      customOption.selected = true;
    }
    fireEvent.change(select);

    const minInput = await screen.findByPlaceholderText("1");
    const maxInput = await screen.findByPlaceholderText("100");
    fireEvent.input(minInput, { target: { value: "500" } });
    fireEvent.input(maxInput, { target: { value: "100" } });

    const saveButton = screen.getByRole("button", { name: "save" });
    fireEvent.click(saveButton);

    await waitFor(() => {
      expect(modals.isModalOpen("SimpleModal")).toBe(true);
    });
  });
});
