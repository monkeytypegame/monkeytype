import { Configuration } from "@monkeytype/schemas/configuration";

/** The parts of the configuration that matter in an emergency. */
export type Switch = {
  path: string;
  label: string;
  hint: string;
  /** what it is when the site works as usual, on if missing */
  usual?: false;
  get: (configuration: Configuration) => boolean;
};

export const SWITCHES: Switch[] = [
  {
    path: "maintenance",
    label: "maintenance",
    hint: "turns the whole api off, except for this panel",
    usual: false,
    get: (it) => it.maintenance,
  },
  {
    path: "results.savingEnabled",
    label: "saving results",
    hint: "off: tests aren't saved",
    get: (it) => it.results.savingEnabled,
  },
  {
    path: "users.signUp",
    label: "sign ups",
    hint: "off: nobody can create an account",
    get: (it) => it.users.signUp,
  },
  {
    path: "dailyLeaderboards.enabled",
    label: "daily leaderboards",
    hint: "",
    get: (it) => it.dailyLeaderboards.enabled,
  },
  {
    path: "leaderboards.weeklyXp.enabled",
    label: "weekly xp leaderboards",
    hint: "",
    get: (it) => it.leaderboards.weeklyXp.enabled,
  },
  {
    path: "users.autoBan.enabled",
    label: "automatic bans",
    hint: "off: the anticheat still rejects results",
    get: (it) => it.users.autoBan.enabled,
  },
  {
    path: "users.profiles.enabled",
    label: "profiles",
    hint: "",
    get: (it) => it.users.profiles.enabled,
  },
  {
    path: "users.inbox.enabled",
    label: "inbox",
    hint: "off: rewards aren't sent either",
    get: (it) => it.users.inbox.enabled,
  },
  {
    path: "connections.enabled",
    label: "friends",
    hint: "",
    get: (it) => it.connections.enabled,
  },
  {
    path: "users.discordIntegration.enabled",
    label: "discord linking",
    hint: "",
    get: (it) => it.users.discordIntegration.enabled,
  },
  {
    path: "quotes.submissionsEnabled",
    label: "quote submissions",
    hint: "",
    get: (it) => it.quotes.submissionsEnabled,
  },
  {
    path: "quotes.reporting.enabled",
    label: "reports",
    hint: "",
    get: (it) => it.quotes.reporting.enabled,
  },
  {
    path: "apeKeys.acceptKeys",
    label: "ape keys",
    hint: "off: third party apps can't use the api",
    get: (it) => it.apeKeys.acceptKeys,
  },
];
