import { render, fireEvent } from "@solidjs/testing-library";
import { createSignal } from "solid-js";
import { describe, it, expect, vi, beforeEach } from "vitest";

import { Theme } from "../../../src/ts/components/core/Theme";
import { ThemeWithName } from "../../../src/ts/constants/themes";
import * as Loader from "../../../src/ts/states/loader-bar";
import * as Notifications from "../../../src/ts/states/notifications";
import * as ThemeSignal from "../../../src/ts/theme/state";

vi.mock("../../../src/ts/constants/themes", () => ({
  themes: {
    dracula: { hasCss: true },
    serika: {},
  },
}));

vi.mock("./FavIcon", () => ({
  FavIcon: () => <div id="favicon" />,
}));

describe("Theme component", () => {
  const [themeSignal, setThemeSignal] = createSignal<ThemeWithName>({} as any);
  const themeSignalMock = vi.spyOn(ThemeSignal, "getTheme");
  const [configuredTheme, setConfiguredTheme] = createSignal<ThemeWithName>(
    {} as any,
  );
  vi.spyOn(ThemeSignal, "getConfiguredTheme").mockImplementation(() =>
    configuredTheme(),
  );
  const loaderShowMock = vi.spyOn(Loader, "showLoaderBar");
  const loaderHideMock = vi.spyOn(Loader, "hideLoaderBar");
  const notificationAddMock = vi.spyOn(Notifications, "showNoticeNotification");

  beforeEach(() => {
    vi.useFakeTimers();
    vi.clearAllMocks();
    loaderShowMock.mockClear();
    loaderHideMock.mockClear();
    notificationAddMock.mockClear();
    themeSignalMock.mockImplementation(() => themeSignal());
    setThemeSignal({
      name: "dracula",
      bg: "#000",
      main: "#fff",
      caret: "#fff",
      sub: "#aaa",
      subAlt: "#888",
      text: "#fff",
      error: "#f00",
      errorExtra: "#c00",
      colorfulError: "#f55",
      colorfulErrorExtra: "#c55",
    });
    setConfiguredTheme({ name: "serika", bg: "#111" } as any);
    localStorage.removeItem("firstPaintThemeCss");
  });

  it("injects CSS variables based on theme", () => {
    const { style } = renderComponent();

    expect(style.innerHTML).toEqual(`
:root {
    --bg-color: #000;
    --main-color: #fff;
    --caret-color: #fff;
    --sub-color: #aaa;
    --sub-alt-color: #888;
    --text-color: #fff;
    --error-color: #f00;
    --error-extra-color: #c00;
    --colorful-error-color: #f55;
    --colorful-error-extra-color: #c55;
}`);
  });

  it("updates CSS variables based on signal", () => {
    setThemeSignal({ name: "serika", bg: "#f00" } as any);
    const { style } = renderComponent();

    expect(style.innerHTML).toContain("--bg-color: #f00;");
  });

  it("loads CSS file and shows loader when theme has CSS", () => {
    const { css } = renderComponent();

    expect(css.getAttribute("href")).toBe("/themes/dracula.css");
    expect(loaderShowMock).toHaveBeenCalledOnce();
    fireEvent.load(css);
    expect(loaderHideMock).toHaveBeenCalledOnce();
  });

  it("removes CSS when theme has no CSS", async () => {
    setThemeSignal((prev) => ({
      ...prev,
      name: "serika" as ThemeWithName["name"],
    }));
    const { css } = renderComponent();
    expect(css).not.toBeInTheDocument();
  });

  it("removes CSS when theme is custom", async () => {
    setThemeSignal((prev) => ({
      ...prev,
      name: "custom" as ThemeWithName["name"],
    }));
    const { css } = renderComponent();
    expect(css).not.toBeInTheDocument();
  });

  it("handles CSS load error", () => {
    const { css } = renderComponent();
    expect(loaderShowMock).toHaveBeenCalledOnce();
    fireEvent.error(css);
    expect(loaderHideMock).toHaveBeenCalledOnce();
    expect(notificationAddMock).toHaveBeenCalledWith("Failed to load theme");
  });

  it("renders favicon", () => {
    const { favIcon } = renderComponent();

    expect(favIcon).toBeInTheDocument();
    expect(favIcon).toBeEmptyDOMElement(); //mocked
  });

  it("marks the body dark for a dark background", () => {
    renderComponent();
    expect(document.body).toHaveClass("darkMode");

    setThemeSignal((prev) => ({ ...prev, bg: "#fff" }));
    expect(document.body).not.toHaveClass("darkMode");
  });

  it("caches the configured theme for the first paint", () => {
    renderComponent();
    expect(cachedCss()).toContain("--bg-color: #111;");

    setConfiguredTheme((prev) => ({ ...prev, bg: "#222" }));
    expect(cachedCss()).toContain("--bg-color: #222;");
  });

  it("doesn't cache the theme on screen (random, preview)", () => {
    renderComponent();
    setThemeSignal((prev) => ({ ...prev, bg: "#333" }));
    vi.runAllTimers();
    expect(cachedCss()).not.toContain("#333");
  });

  function cachedCss(): string | null {
    return localStorage.getItem("firstPaintThemeCss");
  }

  function renderComponent(): {
    style: HTMLStyleElement;
    css: HTMLLinkElement;
    metaThemeColor: HTMLMetaElement;
    favIcon: HTMLElement;
  } {
    render(() => <Theme />);

    //wait for debounce
    vi.runAllTimers();

    //make sure content is rendered to the head, not the body
    const head = document.head;

    return {
      // oxlint-disable-next-line typescript/no-non-null-assertion
      style: head.querySelector("style#theme")!,
      // oxlint-disable-next-line typescript/no-non-null-assertion
      css: head.querySelector("link#currentTheme")!,
      // oxlint-disable-next-line typescript/no-non-null-assertion
      metaThemeColor: head.querySelector("meta#metaThemeColor")!,
      // oxlint-disable-next-line typescript/no-non-null-assertion
      favIcon: head.querySelector("#favicon")!,
    };
  }
});
