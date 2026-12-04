import { initContract } from "@ts-rest/core";
import { adminContract } from "./admin";
import { configsContract } from "./configs";
import { presetsContract } from "./presets";
import { psasContract } from "./psas";
import { publicContract } from "./public";
import { leaderboardsContract } from "./leaderboards";
import { resultsContract } from "./results";
import { configurationContract } from "./configuration";
import { devContract } from "./dev";
import { usersContract } from "./users";
import { quotesContract } from "./quotes";
import { keystrokeLogsContract } from "./keystroke-logs";

const c = initContract();

export const contract = c.router({
  admin: adminContract,
  configs: configsContract,
  presets: presetsContract,
  psas: psasContract,
  public: publicContract,
  leaderboards: leaderboardsContract,
  results: resultsContract,
  configuration: configurationContract,
  dev: devContract,
  users: usersContract,
  quotes: quotesContract,
  keystrokeLogs: keystrokeLogsContract,
});

/**
 * Whenever there is a breaking change with old frontend clients increase this number.
 * This will inform the frontend to refresh.
 */
export const COMPATIBILITY_CHECK = 5;
export const COMPATIBILITY_CHECK_HEADER = "X-Compatibility-Check";
