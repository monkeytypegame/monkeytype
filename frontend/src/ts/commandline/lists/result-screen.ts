import * as TestLogic from "../../test/test-logic";
import { toggleResultWords } from "../../test/words-history";
import {
  showErrorNotification,
  showSuccessNotification,
} from "../../states/notifications";
import * as TestWords from "../../test/engine/test-words";
import { getConfig } from "../../config/store";
import * as PractiseWords from "../../test/engine/practise-words";
import { Command, CommandsSubgroup } from "../types";
import { getInputHistory } from "@monkeytype/event-log/stats";
import { getResultData, isTestFinished } from "../../test/engine/state";
import { showModal } from "../../states/modals";
import {
  captureAndCopyToClipboard,
  captureAndDownload,
} from "../../test/screenshot";

const practiceSubgroup: CommandsSubgroup = {
  title: "Practice words...",
  list: [
    {
      id: "practiseWordsMissed",
      display: "missed",
      exec: (): void => {
        PractiseWords.init("words", false);
        void TestLogic.restartTest({
          practiseMissed: true,
        });
      },
    },
    {
      id: "practiseWordsSlow",
      display: "slow",
      exec: (): void => {
        PractiseWords.init("off", true);
        void TestLogic.restartTest({
          practiseMissed: true,
        });
      },
    },
    {
      id: "practiseWordsBoth",
      display: "both",
      exec: (): void => {
        PractiseWords.init("words", true);
        void TestLogic.restartTest({
          practiseMissed: true,
        });
      },
    },
    {
      id: "practiseWordsCustom",
      display: "custom...",
      opensModal: true,
      exec: (): void => {
        showModal("PractiseWords");
      },
    },
  ],
};

const commands: Command[] = [
  {
    id: "nextTest",
    display: "Next test",
    alias: "restart start begin type test typing",
    fa: { icon: "fa-chevron-right" },
    available: (): boolean => {
      return isTestFinished();
    },
    exec: (): void => {
      void TestLogic.restartTest();
    },
  },
  {
    id: "repeatTest",
    display: "Repeat test",
    fa: { icon: "fa-sync-alt" },
    exec: (): void => {
      void TestLogic.restartTest({
        withSameWordset: true,
      });
    },
    available: (): boolean => {
      return isTestFinished();
    },
  },
  {
    id: "practiseWords",
    display: "Practice words...",
    fa: { icon: "fa-exclamation-triangle" },
    subgroup: practiceSubgroup,
    available: (): boolean => {
      return isTestFinished();
    },
  },
  {
    id: "toggleWordHistory",
    display: "Toggle word history",
    fa: { icon: "fa-align-left" },
    exec: (): void => {
      toggleResultWords();
    },
    available: (): boolean => {
      return isTestFinished();
    },
  },
  {
    id: "copyScreenshot",
    display: "Copy screenshot to clipboard",
    fa: { icon: "fa-copy" },
    alias: "copy image clipboard",
    exec: (): void => {
      setTimeout(() => {
        void captureAndCopyToClipboard();
      }, 500);
    },
    available: (): boolean => {
      return isTestFinished();
    },
  },
  {
    id: "downloadScreenshot",
    display: "Download screenshot",
    fa: { icon: "fa-download" },
    alias: "save image download file",
    exec: (): void => {
      setTimeout(async () => {
        void captureAndDownload();
      }, 500);
    },
    available: (): boolean => {
      return isTestFinished();
    },
  },
  {
    id: "copyWordsToClipboard",
    display: "Copy words to clipboard",
    fa: { icon: "fa-copy" },
    exec: (): void => {
      const eventLog = getResultData()?.eventLog;
      if (eventLog === undefined) {
        showErrorNotification("No event log found!");
        return;
      }

      const inputHistory = getInputHistory(eventLog);
      const words =
        getConfig.mode === "zen"
          ? inputHistory.join("")
          : TestWords.words
              .get()
              .slice(0, inputHistory.length)
              .map((word) => word.textWithCommit)
              .join("");

      navigator.clipboard.writeText(words).then(
        () => {
          showSuccessNotification("Copied to clipboard");
        },
        () => {
          showErrorNotification("Failed to copy!");
        },
      );
    },
    available: (): boolean => {
      return isTestFinished();
    },
  },
];
export default commands;
