import { ThemeName } from "@monkeytype/schemas/configs";
import { z } from "zod";

const hexColorSchema = z
  .string()
  .regex(
    /^#([0-9a-fA-F]{3,4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/,
    "Invalid hex color",
  );

export const ThemeSchema = z.object({
  hasCss: z.boolean().optional(),
  bg: hexColorSchema,
  main: hexColorSchema,
  caret: hexColorSchema,
  sub: hexColorSchema,
  subAlt: hexColorSchema,
  text: hexColorSchema,
  error: hexColorSchema,
  errorExtra: hexColorSchema,
  colorfulError: hexColorSchema,
  colorfulErrorExtra: hexColorSchema,
});
export type Theme = z.infer<typeof ThemeSchema>;
export type ColorName = keyof Omit<Theme, "hasCss">;
export const themes: Record<ThemeName, Theme> = {
  catppuccin: {
    bg: "#1e1e2e",
    caret: "#f2cdcd",
    main: "#cba6f7",
    sub: "#7f849c",
    subAlt: "#181825",
    text: "#cdd6f4",
    error: "#f38ba8",
    errorExtra: "#eba0ac",
    colorfulError: "#f38ba8",
    colorfulErrorExtra: "#eba0ac",
    hasCss: true,
  },
  dracula: {
    bg: "#282a36",
    caret: "#bd93f9",
    main: "#bd93f9",
    sub: "#6272a4",
    subAlt: "#20222c",
    text: "#f8f8f2",
    error: "#ff5555",
    errorExtra: "#f1fa8c",
    colorfulError: "#ff5555",
    colorfulErrorExtra: "#f1fa8c",
    hasCss: true,
  },
  gruvbox_dark: {
    bg: "#282828",
    caret: "#fabd2f",
    main: "#d79921",
    sub: "#665c54",
    subAlt: "#212121",
    text: "#ebdbb2",
    error: "#fb4934",
    errorExtra: "#cc241d",
    colorfulError: "#cc241d",
    colorfulErrorExtra: "#9d0006",
  },
  nord: {
    bg: "#242933",
    caret: "#eceff4",
    main: "#88c0d0",
    sub: "#929aaa",
    subAlt: "#2e3440",
    text: "#d8dee9",
    error: "#bf616a",
    errorExtra: "#793e44",
    colorfulError: "#bf616a",
    colorfulErrorExtra: "#793e44",
  },
  nord_light: {
    bg: "#eceff4",
    caret: "#8fbcbb",
    main: "#8fbcbb",
    sub: "#6a7791",
    subAlt: "#d8dee9",
    text: "#8fbcbb",
    error: "#bf616a",
    errorExtra: "#793e44",
    colorfulError: "#bf616a",
    colorfulErrorExtra: "#793e44",
  },
  serika: {
    bg: "#e1e1e3",
    caret: "#e2b714",
    main: "#e2b714",
    sub: "#aaaeb3",
    subAlt: "#d1d3d8",
    text: "#323437",
    error: "#da3333",
    errorExtra: "#791717",
    colorfulError: "#da3333",
    colorfulErrorExtra: "#791717",
  },
  serika_dark: {
    bg: "#323437",
    caret: "#e2b714",
    main: "#e2b714",
    sub: "#646669",
    subAlt: "#2c2e31",
    text: "#d1d0c5",
    error: "#ca4754",
    errorExtra: "#7e2a33",
    colorfulError: "#ca4754",
    colorfulErrorExtra: "#7e2a33",
  },
  solarized_light: {
    bg: "#fdf6e3",
    caret: "#dc322f",
    main: "#859900",
    sub: "#2aa198",
    subAlt: "#e2d8be",
    text: "#181819",
    error: "#d33682",
    errorExtra: "#9b225c",
    colorfulError: "#d33682",
    colorfulErrorExtra: "#9b225c",
  },
};

export type ThemeWithName = Theme & { name: ThemeName };
export const ThemesList: ThemeWithName[] = Object.keys(themes)
  .sort()
  .map((it) => ({
    ...themes[it as ThemeName],
    name: it as ThemeName,
  }));
