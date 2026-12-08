import { getConfig } from "../../config/store";
import { getCustomTextSettings } from "../../test/engine/custom-text";
import { getTestSettings } from "../../test/engine/test-settings";
import * as TestLogic from "../../test/test-logic";
import { Command, CommandsSubgroup } from "../types";

function canBailOut(): boolean {
  const limit = getCustomTextSettings().limit;
  return (
    (getConfig.mode === "custom" &&
      getTestSettings().customTextIndicator?.isLong === true) ||
    (getConfig.mode === "custom" &&
      (limit.mode === "word" || limit.mode === "section") &&
      (limit.value >= 5000 || limit.value === 0)) ||
    (getConfig.mode === "custom" &&
      limit.mode === "time" &&
      (limit.value >= 3600 || limit.value === 0)) ||
    (getConfig.mode === "words" && getConfig.words >= 5000) ||
    getConfig.words === 0 ||
    (getConfig.mode === "time" &&
      (getConfig.time >= 3600 || getConfig.time === 0)) ||
    getConfig.mode === "zen"
  );
}

const subgroup: CommandsSubgroup = {
  title: "Are you sure...",
  list: [
    {
      id: "bailOutNo",
      display: "Nevermind",
      available: (): boolean => {
        return canBailOut();
      },
    },
    {
      id: "bailOutForSure",
      display: "Yes, I am sure",
      exec: (): void => {
        TestLogic.finish({ type: "bailedOut" });
      },
      available: (): boolean => {
        return canBailOut();
      },
    },
  ],
};

const commands: Command[] = [
  {
    id: "bailOut",
    display: "Bail out...",
    fa: { icon: "fa-running" },
    subgroup,
    visible: false,
    available: (): boolean => {
      return canBailOut();
    },
  },
];

export default commands;
