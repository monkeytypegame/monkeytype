// Bot detected help links (?botDetectedHelp=1): a url action (../action.ts)

import { z } from "zod";

import { showModal } from "../../states/modals";
import { defineSearchAction } from "../action";

export const botDetectedHelpAction = defineSearchAction({
  in: "search",
  param: "botDetectedHelp",
  encoding: "plain",
  failure: "Failed to open bot detected help",
  // its presence is the action: the value only has to be there
  schema: z.string(),
  apply: (): void => {
    showModal("BotDetectedHelp");
  },
});
