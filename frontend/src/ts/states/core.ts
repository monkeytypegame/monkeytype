import { createSignal } from "solid-js";
import { z } from "zod";

import { LocalStorageWithSchema } from "../utils/local-storage-with-schema";

export const [getVersion, setVersion] = createSignal<{
  text: string;
  isNew: boolean;
}>({
  text: "",
  isNew: false,
});

export const [getGlobalOffsetTop, setGlobalOffsetTop] = createSignal(0);
// #app stays hidden until the config and auth are loaded (see boot.ts)
export const [isAppReady, setAppReady] = createSignal(false);
export const [getIsScreenshotting, setIsScreenshotting] = createSignal(false);

export const CustomTextIndicatorSchema = z.object({
  name: z.string(),
  isLong: z.boolean(),
});
export type CustomTextIndicator = z.infer<typeof CustomTextIndicatorSchema>;

// book mode ("long custom text") has to survive a reload: the remaining text is
// restored from customTextSettings, so the name and the long flag must come back
// too, or the notice disappears and the progress saving is skipped
const customTextIndicatorLS =
  new LocalStorageWithSchema<CustomTextIndicator | null>({
    key: "customTextIndicator",
    schema: CustomTextIndicatorSchema.nullable(),
    fallback: null,
  });

const [getCustomTextIndicatorSignal, setCustomTextIndicatorSignal] =
  createSignal<CustomTextIndicator | undefined>(
    customTextIndicatorLS.get() ?? undefined,
  );

export function getCustomTextIndicator(): CustomTextIndicator | undefined {
  return getCustomTextIndicatorSignal();
}

export function setCustomTextIndicator(
  value: CustomTextIndicator | undefined,
): void {
  setCustomTextIndicatorSignal(value);

  if (value?.isLong === true) {
    customTextIndicatorLS.set(value);
  } else {
    customTextIndicatorLS.remove();
  }
}
