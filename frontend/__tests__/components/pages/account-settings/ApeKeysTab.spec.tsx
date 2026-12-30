import { ApeKeys } from "@monkeytype/schemas/ape-keys";
import { render, screen, waitFor } from "@solidjs/testing-library";
import { QueryClientProvider } from "@tanstack/solid-query";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { get, save } = vi.hoisted(() => ({ get: vi.fn(), save: vi.fn() }));
vi.mock("../../../../src/ts/ape", () => ({
  default: { apeKeys: { get, save } },
}));
vi.mock("../../../../src/ts/auth/state", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  isAuthenticated: () => true,
}));
// needs a router, and has nothing to do with the keys
vi.mock("../../../../src/ts/components/pages/account-settings/utils", () => ({
  Section: () => null,
}));

import { ApeKeysTab } from "../../../../src/ts/components/pages/account-settings/ApeKeysTab";
import { queryClient } from "../../../../src/ts/queries";

const key = {
  enabled: true,
  createdOn: 1000,
  modifiedOn: 1000,
  lastUsedOn: 1000,
};
const NOTICE = /may have been exposed in a security incident/;

async function renderKeys(data: ApeKeys): Promise<void> {
  get.mockResolvedValue({ status: 200, body: { message: "", data } });
  await queryClient.resetQueries();
  render(() => (
    <QueryClientProvider client={queryClient}>
      <ApeKeysTab />
    </QueryClientProvider>
  ));
  for (const { name } of Object.values(data)) {
    await waitFor(() => expect(screen.getByText(name)).toBeInTheDocument());
  }
}

function row(name: string): HTMLElement {
  return screen.getByText(name).closest("tr") as HTMLElement;
}

describe("ApeKeysTab", () => {
  beforeEach(() => vi.clearAllMocks());

  it("shows no notice without blocked keys", async () => {
    await renderKeys({ a: { ...key, name: "normal" } });

    expect(screen.queryByText(NOTICE)).not.toBeInTheDocument();
    expect(row("normal").querySelector(".fa-check-square")).not.toBeNull();
  });

  it("explains blocked keys and has no switch for them", async () => {
    await renderKeys({
      a: { ...key, name: "normal" },
      b: { ...key, name: "leaked", blocked: true },
    });

    expect(screen.getByText(NOTICE)).toBeInTheDocument();
    expect(row("normal").querySelector(".fa-ban")).toBeNull();
    expect(row("leaked").querySelector(".fa-ban")).not.toBeNull();
    expect(row("leaked").querySelector(".fa-check-square")).toBeNull();
    // they can still be deleted
    expect(row("leaked").querySelector(".fa-trash-alt")).not.toBeNull();
  });
});
