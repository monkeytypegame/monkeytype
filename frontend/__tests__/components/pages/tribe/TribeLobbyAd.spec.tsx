// static json (layouts...) read from disk, the config store loads some
import "../../../__harness__/mock-static";
import { render } from "@solidjs/testing-library";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { reinstateAds, page } = vi.hoisted(() => ({
  reinstateAds: vi.fn(),
  page: { visible: "tribe" },
}));
vi.mock("../../../../src/ts/integrations/ads", () => ({ reinstateAds }));
vi.mock("../../../../src/ts/states/router", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  getVisiblePage: () => page.visible,
}));

import { TribeLobbyAd } from "../../../../src/ts/components/pages/tribe/TribeLobbyAd";
import { setConfigStore } from "../../../../src/ts/config/store";

let resize: ((height: number) => void) | undefined;

describe("TribeLobbyAd", () => {
  beforeEach(() => {
    reinstateAds.mockClear();
    resize = undefined;
    page.visible = "tribe";
    vi.stubGlobal(
      "ResizeObserver",
      class {
        constructor(callback: (entries: object[]) => void) {
          resize = (height) => callback([{ contentRect: { height } }]);
        }
        observe = vi.fn();
        disconnect = vi.fn();
      },
    );
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    setConfigStore("ads", "result");
  });

  it.each(["result", "on", "sellout"] as const)("is there with %s", (ads) => {
    setConfigStore("ads", ads);
    const { container } = render(() => <TribeLobbyAd />);
    expect(container.querySelector("#ad-tribe-1-wrapper")).not.toBeNull();
  });

  it("isn't there with ads off", () => {
    setConfigStore("ads", "off");
    const { container } = render(() => <TribeLobbyAd />);
    expect(container.querySelector(".ad")).toBeNull();
  });

  it("is placed once the lobby is on the page", () => {
    setConfigStore("ads", "sellout");
    const { container } = render(() => <TribeLobbyAd />);
    expect(container.querySelector("#ad-tribe-1-wrapper")).not.toBeNull();
    expect(reinstateAds).not.toHaveBeenCalled();
    resize?.(90);
    expect(reinstateAds).toHaveBeenCalledTimes(1);
  });

  it("leaves it to the router while the page is opening", () => {
    page.visible = "test";
    setConfigStore("ads", "sellout");
    render(() => <TribeLobbyAd />);
    expect(resize).toBeUndefined();
  });
});
