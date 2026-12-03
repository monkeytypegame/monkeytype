import { z } from "zod";
import { customEnumErrorHandler } from "./util";

export const ThemeNameSchema = z.enum(
  [
    "serika_dark",
    "serika",
    "dracula",
    "nord",
    "nord_light",
    "catppuccin",
    "gruvbox_dark",
    "solarized_light",
  ],
  {
    errorMap: customEnumErrorHandler("Must be a known theme"),
  },
);
