/**
 * The anticheat help questionnaire: the questions asked of someone the
 * anticheat has flagged, in the order they are asked.
 *
 * This file is the whole questionnaire — add a question by appending to
 * `anticheatHelpQuestions`, and nothing else needs to change.
 *
 * - `id` is what gets stored in localStorage as ruled out, so never reuse or
 *   rename one.
 * - `title` is the yes/no question, `instructions` the fix shown after a yes.
 * - `platform` limits a question to one platform; leave it out to ask everyone.
 */

export type AnticheatHelpPlatform = "linux" | "macos" | "windows" | "mobile";

type AnticheatHelpQuestion = {
  id: string;
  title: string;
  instructions: string;
  platform?: AnticheatHelpPlatform;
};

export const anticheatHelpQuestions: AnticheatHelpQuestion[] = [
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
      "KDE sends key presses with different timing than other desktops. Check your input settings: try the other session type (X11 or Wayland) at the login screen, and check whether an input method is running, then take a few tests in each.",
  },
  {
    id: "mobile",
    platform: "mobile",
    title: "Are you typing on a mobile device?",
    instructions:
      "Mobile keyboards can't report key timings the way the anticheat expects, so it will often flag mobile tests. If you mostly type on mobile, opt out of the leaderboards in your account settings.",
  },
];
