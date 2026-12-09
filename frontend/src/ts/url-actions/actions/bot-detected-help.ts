// Bot detected help links (?botDetectedHelp): a url action (../action.ts)

import { z } from "zod";

import { showModal } from "../../states/modals";
import { defineSearchAction } from "../action";

export const botDetectedHelpAction = defineSearchAction({
  in: "search",
  param: "botDetectedHelp",
  encoding: "plain",
  failure: "Failed to open bot detected help",
  // the param on its own is the link, so its value is never read
  valueless: true,
  schema: z.string(),
  apply: (): void => {
    showModal("BotDetectedHelp");
  },
});
