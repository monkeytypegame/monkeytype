import { cleanup, render } from "@solidjs/testing-library";
import { afterEach, describe, expect, it, vi } from "vitest";

import { handleResult } from "../../../../src/ts/components/common/form/utils";
import { Register } from "../../../../src/ts/components/pages/login/Register";

// spy on handleResult (real impl kept) to observe the async email validation
vi.mock(
  "../../../../src/ts/components/common/form/utils",
  async (importOriginal) => {
    const mod =
      await importOriginal<
        typeof import("../../../../src/ts/components/common/form/utils")
      >();
    return { ...mod, handleResult: vi.fn(mod.handleResult) };
  },
);

/**
 * The email field's async validator (education/typo/disposable warnings)
 * must run even while the linked verify-email field reports a mismatch:
 * form-core aborts a field's async validation when its sync pass — which
 * includes `onChangeListenTo` linked fields — has errored, unless
 * `asyncAlways` is set (regression from #7816, commit 1cefe7cf40).
 * The warning meta must also clear again once the value stops matching.
 */
describe("Register email warning", () => {
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it("sets the education email warning while typing, despite the verify mismatch, and clears it again", async () => {
    const { container } = render(() => <Register />);
    const email = container.querySelector<HTMLInputElement>(
      "input[name='email']",
    );
    expect(email).not.toBeNull();
    if (!email) throw new Error("email input not found");

    const type = async (value: string): Promise<void> => {
      email.value = value;
      email.dispatchEvent(new Event("input", { bubbles: true }));
      await new Promise((resolve) => setTimeout(resolve, 300));
    };

    const handleResultMock = vi.mocked(handleResult);

    await type("test@example.edu");
    expect(handleResultMock).toHaveBeenCalled();
    const firstCall = handleResultMock.mock.calls.at(-1);
    expect(firstCall).toBeDefined();
    const [fieldApi, results] = firstCall as [
      Parameters<typeof handleResult>[0],
      { type: string; message: string }[] | undefined,
    ];
    expect(results).toEqual(
      expect.arrayContaining([
        { type: "warning", message: expect.stringContaining("education") },
      ]),
    );
    // oxlint-disable-next-line typescript/no-unnecessary-type-assertion
    expect((fieldApi.getMeta() as Record<string, unknown>)["hasWarning"]).toBe(
      true,
    );

    // a plain valid email must clear the warning again
    await type("plain@example.com");
    expect(handleResultMock.mock.calls.at(-1)?.[1]).toBeUndefined();
    // oxlint-disable-next-line typescript/no-unnecessary-type-assertion
    expect((fieldApi.getMeta() as Record<string, unknown>)["hasWarning"]).toBe(
      false,
    );
  });
});
