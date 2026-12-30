import { z } from "zod";

import { addBanner } from "../states/banners";
import { LocalStorageWithSchema } from "../utils/local-storage-with-schema";

const closed = new LocalStorageWithSchema({
  key: "securityBannerClosed",
  schema: z.boolean(),
  fallback: false,
});

// ends by itself, this file can be deleted after that
const SHOW_UNTIL = Date.UTC(2027, 1, 1);

/** Also true for users who closed the banner. */
export function isRunning(): boolean {
  return Date.now() < SHOW_UNTIL;
}

export function showIfNotClosedBefore(): void {
  if (closed.get() || !isRunning()) return;

  addBanner({
    level: "error",
    icon: "fas fa-fw fa-exclamation-triangle",
    customContent: (
      <>
        Security incident: if you changed your password in settings since 28 May
        2024, change it again. If you use an Ape Key, create a new one.{" "}
        <a
          target="_blank"
          rel="noopener"
          href="https://github.com/monkeytypegame/monkeytype/discussions/8721"
        >
          Click here for more details
        </a>
      </>
    ),
    onClose: () => {
      closed.set(true);
    },
  });
}
