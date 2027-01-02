import { getTestSettings } from "../../test/engine/test-settings";
import * as TestLogic from "../../test/test-logic";
import { Command, CommandsSubgroup } from "../types";

function canBailOut(): boolean {
  const settings = getTestSettings();
  const limit = settings.customText.limit;
  return (
    (settings.mode === "custom" && settings.savedCustomText?.isLong === true) ||
    (settings.mode === "custom" &&
      (limit.mode === "word" || limit.mode === "section") &&
      (limit.value >= 5000 || limit.value === 0)) ||
    (settings.mode === "custom" &&
      limit.mode === "time" &&
      (limit.value >= 3600 || limit.value === 0)) ||
    (settings.mode === "words" && settings.words >= 5000) ||
    settings.words === 0 ||
    (settings.mode === "time" &&
      (settings.time >= 3600 || settings.time === 0)) ||
    settings.mode === "zen"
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
