import { cleanup, fireEvent, render, screen } from "@solidjs/testing-library";
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RegisteredRouter,
  RouterProvider,
} from "@tanstack/solid-router";
import { JSXElement } from "solid-js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";

// opens indexedDB on import, which jsdom lacks
vi.mock("../../../../src/ts/utils/file-storage", () => ({
  default: {
    getFile: vi.fn(),
    storeFile: vi.fn(),
    deleteFile: vi.fn(),
    hasFile: vi.fn(),
    track: vi.fn(() => undefined),
  },
}));

// avoids dangling relative fetch("/layouts/qwerty.json") rejections in jsdom
vi.mock("../../../../src/ts/hooks/useResourceWithPromise", () => ({
  useResourceWithPromise: () => [
    () => undefined,
    { promise: Promise.resolve(), reset: vi.fn() },
  ],
}));

import { Button } from "../../../../src/ts/components/common/Button";
import { Theme } from "../../../../src/ts/components/pages/settings/custom-setting/Theme";
import { SettingsPage } from "../../../../src/ts/components/pages/settings/SettingsPage";
import { setConfig } from "../../../../src/ts/config/setters";
import { getConfig } from "../../../../src/ts/config/store";

async function renderWithRouter(
  component: () => JSXElement,
): Promise<ReturnType<typeof render>> {
  const root = createRootRoute({ component: () => <Outlet /> });
  const userData = createRoute({
    getParentRoute: () => root,
    id: "/userData",
    component: () => <Outlet />,
  });
  const settingsRoute = createRoute({
    getParentRoute: () => userData,
    path: "/settings",
    validateSearch: z.object({}).passthrough(),
    component,
  });
  const accountSettingsRoute = createRoute({
    getParentRoute: () => userData,
    path: "/account-settings",
    component: () => <div />,
  });
  const router = createRouter({
    routeTree: root.addChildren([
      userData.addChildren([settingsRoute, accountSettingsRoute]),
    ]),
    history: createMemoryHistory({ initialEntries: ["/settings"] }),
  });

  await router.load();

  return render(() => (
    <RouterProvider router={router as unknown as RegisteredRouter} />
  ));
}

describe("Contribution #4: Settings & Theme accessibility", () => {
  beforeEach(() => {
    setConfig("customTheme", false, { nosave: true });
    setConfig("theme", "serika_dark", { nosave: true });
    setConfig("favThemes", [], { nosave: true });
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  describe("Button ARIA forwarding", () => {
    it("forwards aria-label, aria-expanded, aria-controls, and aria-pressed to plain buttons", () => {
      render(() => (
        <Button
          aria-label="Toggle theme section"
          aria-expanded={true}
          aria-controls="section_theme"
          aria-pressed={false}
        />
      ));

      const button = screen.getByRole("button", {
        name: "Toggle theme section",
      });
      expect(button).toHaveAttribute("aria-expanded", "true");
      expect(button).toHaveAttribute("aria-controls", "section_theme");
      expect(button).toHaveAttribute("aria-pressed", "false");
    });

    it("lets balloon aria-label take precedence over explicit aria-label", () => {
      render(() => (
        <Button
          aria-label="Fallback label"
          balloon={{ text: "Tooltip label", position: "up" }}
        />
      ));

      const button = screen.getByRole("button", { name: "Tooltip label" });
      expect(button).toHaveAttribute("aria-label", "Tooltip label");
    });
  });

  describe("ThemeButton unnested interactive controls", () => {
    it("renders sibling selection and favorite buttons with zero nested interactive controls", async () => {
      const { container } = await renderWithRouter(() => <Theme />);

      expect(container.querySelector("button button")).toBeNull();
      expect(container.querySelector("button [role='button']")).toBeNull();

      const selectButton = screen.getByRole("button", {
        name: "Select theme dracula",
      });
      const favButton = screen.getByRole("button", {
        name: "Favorite dracula theme",
      });

      expect(selectButton).toHaveAttribute("aria-pressed", "false");
      expect(favButton).toHaveAttribute("aria-pressed", "false");

      fireEvent.click(favButton);

      expect(getConfig.favThemes).toContain("dracula");
      expect(getConfig.theme).toBe("serika_dark");

      const unfavButton = screen.getByRole("button", {
        name: "Remove dracula from favorite themes",
      });
      expect(unfavButton).toHaveAttribute("aria-pressed", "true");

      const movedSelectButton = screen.getByRole("button", {
        name: "Select theme dracula",
      });
      fireEvent.click(movedSelectButton);
      expect(getConfig.theme).toBe("dracula");
      expect(movedSelectButton).toHaveAttribute("aria-pressed", "true");
    });
  });

  describe("Custom theme Picker label associations", () => {
    it("links labels to hex inputs, labels palette triggers, and removes hidden color inputs from tab order", async () => {
      setConfig("customTheme", true, { nosave: true });
      const { container } = await renderWithRouter(() => <Theme />);

      const uniqueLabels = [
        "background",
        "main",
        "sub",
        "text",
        "caret",
        "sub alt",
      ];

      for (const label of uniqueLabels) {
        const input = screen.getByLabelText(new RegExp(`^${label}$`));
        expect(input.tagName).toBe("INPUT");
        expect(input).toHaveAttribute("type", "text");

        const paletteButton = screen.getByRole("button", {
          name: `Pick ${label} color`,
        });
        expect(paletteButton).toBeInTheDocument();
      }

      for (const sharedLabel of ["error", "extra error"]) {
        const inputs = screen.getAllByLabelText(new RegExp(`^${sharedLabel}$`));
        expect(inputs).toHaveLength(2);
        for (const input of inputs) {
          expect(input.tagName).toBe("INPUT");
          expect(input).toHaveAttribute("type", "text");
        }

        const paletteButtons = screen.getAllByRole("button", {
          name: `Pick ${sharedLabel} color`,
        });
        expect(paletteButtons).toHaveLength(2);
      }

      const colorInputs = container.querySelectorAll('input[type="color"]');
      expect(colorInputs.length).toBe(10);
      for (const colorInput of colorInputs) {
        expect(colorInput).toHaveAttribute("tabindex", "-1");
        expect(colorInput).toHaveAttribute("aria-hidden", "true");
      }
    });
  });

  describe("SettingsPage section disclosure semantics", () => {
    it("toggles aria-expanded and links aria-controls to section panel id", async () => {
      const { container } = await renderWithRouter(() => <SettingsPage />);

      const toggleButton = screen.getByRole("button", { name: /^theme$/i });
      const controlsId = toggleButton.getAttribute("aria-controls");
      expect(controlsId).toBe("section_theme");
      expect(toggleButton).toHaveAttribute("aria-expanded", "true");

      const controlledPanel = container.querySelector(`#${controlsId}`);
      expect(controlledPanel).not.toBeNull();

      fireEvent.click(toggleButton);
      expect(toggleButton).toHaveAttribute("aria-expanded", "false");

      fireEvent.click(toggleButton);
      expect(toggleButton).toHaveAttribute("aria-expanded", "true");
    }, 30_000);
  });
});
