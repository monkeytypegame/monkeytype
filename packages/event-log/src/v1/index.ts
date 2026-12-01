import { Mode, Mode2 } from "@monkeytype/schemas/shared";
import { CustomTextLimitMode } from "@monkeytype/schemas/util";
import { TestEventNoMs } from "../events";

export const EVENT_LOG_VERSION = 1;
/**
 * One test's full record: every keydown, keyup, input, composition and timer
 * event in order, each with `testMs` (ms since test start, negative before it),
 * plus the context needed to replay it (target words, mode, bailed out).
 * The runtime format: live stats, the result, replay and the event log viewer
 * all read it.
 */
export type EventLogV1 = {
  version: typeof EVENT_LOG_VERSION;
  events: TestEventNoMs[];
  context: EventLogContext;
};

export type EventLogContext = {
  targetWords: string[];
  mode: Mode;
  mode2: Mode2<Mode>;
  customTextLimitMode?: CustomTextLimitMode;
  customTextLimitValue?: number;
  isFunboxWithNospacePropertyActive?: boolean;
  bailedOut: boolean;
  hasKorean: boolean;
};
