/**
 * The bot detected help questionnaire: the questions asked of someone the
 * anticheat has flagged, in the order they are asked.
 *
 * This file is the whole questionnaire — add a question by appending to
 * `botDetectedHelpQuestions`, and nothing else needs to change.
 *
 * - `id` is what gets stored in localStorage as ruled out, so never reuse or
 *   rename one.
 * - `title` is the yes/no question, shown as asked.
 * - `description` says why the anticheat flags this setup, shown after a yes.
 * - `instructions` are the steps to take, one per bullet.
 * - `platform` limits a question to one platform; leave it out to ask everyone.
 */

export type BotDetectedHelpPlatform = "linux" | "macos" | "windows" | "mobile";

type BotDetectedHelpQuestion = {
  id: string;
  title: string;
  description: string;
  instructions: string[];
  platform?: BotDetectedHelpPlatform;
};

export const botDetectedHelpQuestions: BotDetectedHelpQuestion[] = [
  {
    id: "browser-extensions",
    title: "Are you using browser extensions?",
    description: "Extensions change how key presses reach the page.",
    instructions: [
      "Open a private window, where extensions are off.",
      "Sign in to your account there.",
      "Take a few tests.",
      "If the problem is gone, turn extensions off one at a time in your normal window to find the one responsible.",
    ],
  },
  {
    id: "custom-keyboard-firmware",
    title:
      "Are you using custom keyboard firmware with features like homerow mods or tap-hold?",
    description:
      "Homerow mods, tap-hold, tap dance and macros decide when a key press is sent, which can look inhuman to the anticheat.",
    instructions: [
      "Turn them off.",
      "Or set up a layer without them and use that layer for monkeytype.",
    ],
  },
  {
    id: "linux-kde",
    platform: "linux",
    title: "Are you using the KDE desktop?",
    description:
      "KDE pops up alternate characters when a key is held, which changes how key presses reach the page.",
    instructions: [
      "Open settings.",
      "Go to keyboard.",
      "On-screen keyboard.",
      'Disable "show popup when holding a key".',
    ],
  },
  {
    id: "windows-power-toys",
    platform: "windows",
    title: "Are you using PowerToys with Quick Accent enabled?",
    description:
      "Quick Accent watches the space key and replaces it with an accent when it is held, so the space key events are modified in an unrealistic way.",
    instructions: [
      "Open PowerToys settings.",
      "Go to Quick Accent.",
      "Turn it off.",
    ],
  },
  {
    id: "mobile",
    platform: "mobile",
    title: "Are you typing on a mobile device?",
    description:
      "Mobile keyboards can't report key timings the way the anticheat expects, so it will often flag mobile tests.",
    instructions: [
      "If you mostly type on mobile, opt out of the leaderboards in your account settings.",
    ],
  },
];
