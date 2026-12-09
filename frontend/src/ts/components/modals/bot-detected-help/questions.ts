/**
 * The anticheat help questionnaire: the questions asked of someone the
 * anticheat has flagged, in the order they are asked.
 *
 * This file is the whole questionnaire — add a question by appending to
 * `botDetectedHelpQuestions`, and nothing else needs to change.
 *
 * - `id` is what gets stored in localStorage as ruled out, so never reuse or
 *   rename one.
 * - `title` is the yes/no question, `instructions` the fix shown after a yes.
 * - `platform` limits a question to one platform; leave it out to ask everyone.
 */

export type BotDetectedHelpPlatform = "linux" | "macos" | "windows" | "mobile";

type BotDetectedHelpQuestion = {
  id: string;
  title: string;
  instructions: string;
  platform?: BotDetectedHelpPlatform;
};

export const botDetectedHelpQuestions: BotDetectedHelpQuestion[] = [
  {
    id: "browser-extensions",
    title: "Are you using browser extensions?",
    instructions:
      "Extensions change how key presses reach the page. Open a private window, where extensions are off, and sign in to your account there. Take a few tests: if the problem is gone, turn extensions off one at a time in your normal window to find the one responsible.",
  },
  {
    id: "custom-keyboard-firmware",
    title:
      "Are you using custom keyboard firmware with features like homerow mods or tap-hold?",
    instructions:
      "Homerow mods, tap-hold, tap dance and macros decide when a key press is sent, which can look inhuman to the anticheat. Turn them off, or set up a layer without them and use that layer for monkeytype.",
  },
  {
    id: "linux-kde",
    platform: "linux",
    title: "Are you using the KDE desktop?",
    instructions:
      'KDE pops up alternate characters when a key is held, which changes how key presses reach the page. To disable them: open settings, go to keyboard, on-screen keyboard, and disable "show popup when holding a key".',
  },
  {
    id: "windows-power-toys",
    platform: "windows",
    title: "Are you using PowerToys with Quick Accent enabled?",
    instructions:
      "Quick Accent watches the space key and replaces it with an accent when it is held, so the space key events the page sees are not the ones you sent. To disable it: open PowerToys settings, go to Quick Accent, and turn it off.",
  },
  {
    id: "mobile",
    platform: "mobile",
    title: "Are you typing on a mobile device?",
    instructions:
      "Mobile keyboards can't report key timings the way the anticheat expects, so it will often flag mobile tests. If you mostly type on mobile, opt out of the leaderboards in your account settings.",
  },
];
