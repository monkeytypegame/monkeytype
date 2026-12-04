import type { AnyFieldApi } from "@tanstack/solid-form";
import { describe, expect, it } from "vitest";

import { remoteValidationForm } from "../../src/ts/utils/remote-validation";

function fakeFieldApi(): {
  meta: Record<string, unknown>;
  fieldApi: AnyFieldApi;
} {
  const meta: Record<string, unknown> = {};
  const setMeta = (
    updater: (m: Record<string, unknown>) => Record<string, unknown>,
  ): void => {
    Object.assign(meta, updater(meta));
  };
  return { meta, fieldApi: { setMeta } as unknown as AnyFieldApi };
}

describe("remoteValidationForm warning meta", () => {
  it("sets a warning and clears it again once the value is valid", async () => {
    const { meta, fieldApi } = fakeFieldApi();
    let pass = 0;
    const validator = remoteValidationForm(
      async () => ({ status: 200, body: { message: "" } }),
      {
        check: () => {
          pass += 1;
          return pass === 1 ? { warning: "taken" } : true;
        },
      },
    );

    await validator({ value: "john", fieldApi });
    expect(meta["hasWarning"]).toBe(true);
    expect(meta["warnings"]).toEqual(["taken"]);

    await validator({ value: "jane", fieldApi });
    expect(meta["hasWarning"]).toBe(false);
    expect(meta["warnings"]).toBeUndefined();
  });
});
