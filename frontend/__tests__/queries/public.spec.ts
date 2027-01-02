import { QueryClient } from "@tanstack/solid-query";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { getVersionHistoryQueryOptions } from "../../src/ts/queries/public";
import * as JsonData from "../../src/ts/utils/json-data";

describe("version history", () => {
  const getReleasesMock = vi.spyOn(JsonData, "getReleasesFromGitHub");

  beforeEach(() => {
    getReleasesMock.mockReset();
  });

  async function render(body: string): Promise<HTMLElement> {
    getReleasesMock.mockResolvedValue([
      {
        name: "v1.0.0",
        published_at: "2026-01-01T00:00:00Z",
        body,
        draft: false,
        prerelease: false,
      },
    ] as Awaited<ReturnType<typeof JsonData.getReleasesFromGitHub>>);

    const data = await new QueryClient().infiniteQuery(
      getVersionHistoryQueryOptions(),
    );
    const element = document.createElement("div");
    element.innerHTML = data.pages[0]?.releases[0]?.bodyHTML ?? "";
    return element;
  }

  it("formats headings, bold text and links", async () => {
    const element = await render(
      "### Fixes\n\n- **quotes:** fix typo ([#1](https://github.com/monkeytypegame/monkeytype/pull/1))\n",
    );

    expect(element.querySelector("h3")?.textContent).toBe("Fixes");
    expect(element.querySelector("b")?.textContent).toBe("quotes:");
    const link = element.querySelector("a");
    expect(link?.textContent).toBe("#1");
    expect(link?.getAttribute("href")).toBe(
      "https://github.com/monkeytypegame/monkeytype/pull/1",
    );
  });

  it("shows html in release notes as text", async () => {
    const text = `hide <img src="x" onerror="test()"> if xp is < 1000`;
    const element = await render(`- ${text}`);

    expect(element.querySelector("img")).toBeNull();
    expect(element.textContent).toContain(text);
  });

  it("only links to https urls", async () => {
    const element = await render(
      `- [one](javascript:test()) [two](https://example.com/"onclick="test())`,
    );

    const links = [...element.querySelectorAll("a")];
    expect(links.map((it) => it.textContent)).toEqual(["two"]);
    expect(links[0]?.hasAttribute("onclick")).toBe(false);
  });
});
