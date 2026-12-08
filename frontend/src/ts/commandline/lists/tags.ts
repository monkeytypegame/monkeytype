import {
  getTags,
  isTagActive,
  setActiveTags,
  toggleTagActive,
} from "../../queries/tags";
import { getConfig } from "../../config/store";
import * as PaceCaret from "../../test/engine/pace-caret";
import { isAuthenticated } from "../../auth/state";
import { Command, CommandsSubgroup } from "../types";
import { showAddTagModal } from "../../components/modals/AddTagModal";

const subgroup: CommandsSubgroup = {
  title: "Tags...",
  list: [],
  beforeList: (): void => {
    update();
  },
};

const commands: Command[] = [
  {
    id: "changeTags",
    display: "Tags...",
    fa: { icon: "fa-tag" },
    subgroup,
    available: (): boolean => {
      return isAuthenticated();
    },
  },
];

function update(): void {
  const tags = getTags();
  subgroup.list = [];

  if (tags.length > 0) {
    subgroup.list.push({
      id: "clearTags",
      display: `Clear tags`,
      fa: { icon: "fa-times" },
      sticky: true,
      exec: async (): Promise<void> => {
        setActiveTags([]);
        if (
          getConfig.paceCaret === "average" ||
          getConfig.paceCaret === "tagPb" ||
          getConfig.paceCaret === "daily"
        ) {
          await PaceCaret.init();
        }
      },
    });

    for (const tag of tags) {
      subgroup.list.push({
        id: `toggleTag${tag._id}`,
        display: tag.name,
        sticky: true,
        active: () => {
          return isTagActive(tag._id);
        },
        exec: async (): Promise<void> => {
          toggleTagActive(tag._id);

          if (
            getConfig.paceCaret === "average" ||
            getConfig.paceCaret === "tagPb" ||
            getConfig.paceCaret === "daily"
          ) {
            await PaceCaret.init();
          }
        },
      });
    }
  }
  subgroup.list.push({
    id: "createTag",
    display: "Create tag",
    fa: { icon: "fa-plus" },
    shouldFocusTestUI: false,
    opensModal: true,
    exec: (): void => {
      showAddTagModal();
    },
  });
}

export default commands;
