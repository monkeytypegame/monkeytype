import * as ResultDAL from "../../dal/result";
import * as PublicDAL from "../../dal/public";
import {
  isDevEnvironment,
  omit,
  replaceObjectId,
  replaceObjectIds,
} from "../../utils/misc";
import objectHash from "object-hash";
import Logger from "../../utils/logger";
import "dotenv/config";
import { MonkeyResponse } from "../../utils/monkey-response";
import MonkeyError, { getErrorMessage } from "../../utils/error";
import { isTestTooShort } from "../../utils/validation";
import {
  implemented as anticheatImplemented,
  validateResult,
  detectBot,
} from "../../anticheat/index";
import type { AnticheatLog } from "@monkeytype/schemas/anticheat";
import MonkeyStatusCodes from "../../constants/monkey-status-codes";
import {
  incrementResult,
  incrementDailyLeaderboard,
} from "../../utils/prometheus";
import GeorgeQueue from "../../queues/george-queue";
import {
  getDailyLeaderboard,
  purgeUserFromDailyLeaderboards,
} from "../../utils/daily-leaderboards";
import * as UserDAL from "../../dal/user";
import * as EventLogsDal from "../../dal/event-logs";
import type { DBUser } from "../../dal/user";
import { buildMonkeyMail } from "../../utils/monkey-mail";
import * as WeeklyXpLeaderboard from "../../services/weekly-xp-leaderboard";
import { UAParser } from "ua-parser-js";
import { canFunboxGetPb } from "../../utils/pb";
import { buildDbResult, type DBResult } from "../../utils/result";
import { Configuration } from "@monkeytype/schemas/configuration";
import { addImportantLog, addLog } from "../../dal/logs";
import {
  AddResultRequest,
  AddResultResponse,
  GetLastResultResponse,
  GetResultByIdPath,
  GetResultByIdResponse,
  GetResultsQuery,
  GetResultsResponse,
  UpdateResultTagsBatchRequest,
  UpdateResultTagsBatchResponse,
  UpdateResultTagsRequest,
  UpdateResultTagsResponse,
} from "@monkeytype/contracts/results";
import {
  CompletedEvent,
  PostResultResponse,
  XpBreakdown,
} from "@monkeytype/schemas/results";
import { isSafeNumber, mapRange } from "@monkeytype/util/numbers";
import {
  getCurrentDayTimestamp,
  getStartOfDayTimestamp,
} from "@monkeytype/util/date-and-time";
import { MonkeyRequest } from "../types";
import { getFunbox, checkCompatibility } from "@monkeytype/funbox";
import { tryCatch } from "@monkeytype/util/trycatch";
import { getCachedConfiguration } from "../../init/configuration";
import { getChallenges } from "@monkeytype/challenges";
import type {
  CompressedEventLog,
  EventLog,
  SavedEventLogSlot,
} from "@monkeytype/schemas/event-log";
import {
  getSavedEventLogSlot,
  needsBotCheck,
} from "@monkeytype/event-log/util";
import { decompressEventLog } from "@monkeytype/event-log/compress";
import {
  getKeypressDurations,
  getKeypressSpacing,
} from "@monkeytype/event-log/stats";

try {
  if (!anticheatImplemented()) throw new Error("undefined");
  Logger.success("Anticheat module loaded");
} catch (e) {
  if (isDevEnvironment()) {
    Logger.warning(
      "No anticheat module found. Continuing in dev mode, results will not be validated.",
    );
  } else {
    Logger.error(
      "No anticheat module found. To continue in dev mode, add MODE=dev to your .env file in the backend directory",
    );
    process.exit(1);
  }
}

const FIRST_RESULT_GRACE_MS = 10 * 60 * 1000;

const autoRoleChallengeNames = new Set(
  getChallenges()
    .filter((it) => it.settings?.autoRole)
    .map((it) => it.name),
);

export async function getResults(
  req: MonkeyRequest<GetResultsQuery>,
): Promise<GetResultsResponse> {
  const { uid } = req.ctx.decodedToken;
  const premiumFeaturesEnabled = req.ctx.configuration.users.premium.enabled;
  const { onOrAfterTimestamp = NaN, offset = 0 } = req.query;
  const userHasPremium = await UserDAL.checkIfUserIsPremium(uid);

  const maxLimit =
    premiumFeaturesEnabled && userHasPremium
      ? req.ctx.configuration.results.limits.premiumUser
      : req.ctx.configuration.results.limits.regularUser;

  let limit =
    req.query.limit ??
    Math.min(req.ctx.configuration.results.maxBatchSize, maxLimit);

  //check if premium features are disabled and current call exceeds the limit for regular users
  if (
    userHasPremium &&
    !premiumFeaturesEnabled &&
    limit + offset > req.ctx.configuration.results.limits.regularUser
  ) {
    throw new MonkeyError(503, "Premium feature disabled.");
  }

  if (limit + offset > maxLimit) {
    if (offset < maxLimit) {
      //batch is partly in the allowed ranged. Set the limit to the max allowed and return partly results.
      limit = maxLimit - offset;
    } else {
      throw new MonkeyError(422, `Max results limit of ${maxLimit} exceeded.`);
    }
  }

  const results = await ResultDAL.getResults(uid, {
    onOrAfterTimestamp,
    limit,
    offset,
  });
  void addLog(
    "user_results_requested",
    {
      limit,
      offset,
      onOrAfterTimestamp,
      isPremium: userHasPremium,
    },
    uid,
  );

  return new MonkeyResponse("Results retrieved", replaceObjectIds(results));
}

export async function getResultById(
  req: MonkeyRequest<undefined, undefined, GetResultByIdPath>,
): Promise<GetResultByIdResponse> {
  const { uid } = req.ctx.decodedToken;
  const { resultId } = req.params;

  const result = await ResultDAL.getResult(uid, resultId);
  return new MonkeyResponse("Result retrieved", replaceObjectId(result));
}

export async function getLastResult(
  req: MonkeyRequest,
): Promise<GetLastResultResponse> {
  const { uid } = req.ctx.decodedToken;
  const result = await ResultDAL.getLastResult(uid);
  return new MonkeyResponse("Result retrieved", replaceObjectId(result));
}

export async function updateTags(
  req: MonkeyRequest<undefined, UpdateResultTagsRequest>,
): Promise<UpdateResultTagsResponse> {
  const { uid } = req.ctx.decodedToken;
  const { tagIds, resultId } = req.body;

  await ResultDAL.updateTags(uid, resultId, tagIds);
  const result = await ResultDAL.getResult(uid, resultId);
  applyLegacyResultDefaults(result);

  const user = await UserDAL.getPartialUser(uid, "update tags", ["tags"]);
  const tagPbs = await UserDAL.checkIfTagPb(uid, user, result);
  return new MonkeyResponse("Result tags updated", {
    tagPbs,
  });
}

export async function updateTagsBatch(
  req: MonkeyRequest<undefined, UpdateResultTagsBatchRequest>,
): Promise<UpdateResultTagsBatchResponse> {
  const { uid } = req.ctx.decodedToken;
  const { resultIds, addTagIds, removeTagIds } = req.body;

  if (addTagIds.some((id) => removeTagIds.includes(id))) {
    throw new MonkeyError(
      422,
      "A tag can't be added and removed at the same time",
    );
  }

  await ResultDAL.updateTagsBatch(uid, resultIds, addTagIds, removeTagIds);

  // removing tags never creates a tag pb
  if (addTagIds.length === 0) {
    return new MonkeyResponse("Result tags updated", { tagPbs: [] });
  }

  const user = await UserDAL.getPartialUser(uid, "update tags batch", ["tags"]);
  const results = await ResultDAL.getResultsByIds(uid, resultIds);

  // checkIfTagPb updates user.tags in place, so each result is compared
  // against the pbs set by the results before it
  const tagPbs = new Set<string>();
  for (const result of results) {
    applyLegacyResultDefaults(result);
    for (const tagId of await UserDAL.checkIfTagPb(uid, user, result)) {
      tagPbs.add(tagId);
    }
  }

  return new MonkeyResponse("Result tags updated", {
    tagPbs: [...tagPbs],
  });
}

function applyLegacyResultDefaults(result: DBResult): void {
  result.difficulty ??= "normal";
  result.language ??= "english";
  result.funbox ??= [];
  result.lazyMode ??= false;
  result.punctuation ??= false;
  result.numbers ??= false;
}

export async function addResult(
  req: MonkeyRequest<undefined, AddResultRequest>,
): Promise<AddResultResponse> {
  const { uid } = req.ctx.decodedToken;
  const config = req.ctx.configuration;

  const user = await UserDAL.getUser(uid, "add result");

  const completedEvent = req.body.result;
  completedEvent.uid = uid;

  validateCompletedEvent(completedEvent, user, config);

  await logSuspiciousOrHighWpm(completedEvent, user);

  const uploadedEventLog = await decompressEventLogIfUsed(
    req,
    completedEvent,
    user,
  );
  // before checkResultSpacing: it zeroes incompleteTests (not restartCount)
  // when there is no previous result
  anticheatValidateResult(req, completedEvent, user, uploadedEventLog);

  // lastResultTimestamp is also used in calculateXp later on
  const { data: lastResultTimestamp } = await tryCatch(
    ResultDAL.getLastResultTimestamp(uid),
  );
  checkResultSpacing(completedEvent, user, lastResultTimestamp);

  await anticheatDetectBot(completedEvent, user, config, uploadedEventLog);
  await checkDuplicateResult(completedEvent, user, config);

  let isPb = false;
  let tagPbs: string[] = [];

  if (!completedEvent.bailedOut) {
    [isPb, tagPbs] = await Promise.all([
      UserDAL.checkIfPb(uid, user, completedEvent),
      UserDAL.checkIfTagPb(uid, user, completedEvent),
    ]);
  }

  updateBananasAndDiscordRole(completedEvent, user, isPb);
  handleChallenge(completedEvent, user);

  const totalDurationTypedSeconds = updateTypingStats(uid, completedEvent);

  const stopOnLetterAndInperfectAcc =
    completedEvent.stopOnLetter && completedEvent.acc < 100;

  const userEligibleForLeaderboard = await isUserEligibleForLeaderboard(user);

  const eligibleForDailyLeaderboard =
    canFunboxGetPb(completedEvent) &&
    !completedEvent.bailedOut &&
    userEligibleForLeaderboard &&
    !stopOnLetterAndInperfectAcc;

  const selectedBadgeId = user.inventory?.badges?.find((b) => b.selected)?.id;
  const isPremium =
    (await UserDAL.checkIfUserIsPremium(user.uid, user)) || undefined;

  const dailyLeaderboardRank = eligibleForDailyLeaderboard
    ? await addToDailyLeaderboard(
        completedEvent,
        user,
        config.dailyLeaderboards,
        selectedBadgeId,
        isPremium,
      )
    : -1;

  const streak = await UserDAL.updateStreak(uid, completedEvent.timestamp);
  await awardStreakBadgeIfEarned(user, streak, config);

  const xpGained = await calculateXp(
    completedEvent,
    config.users.xp,
    lastResultTimestamp,
    user.xp ?? 0,
    streak,
  );
  assertValidXp(xpGained, completedEvent, uid);

  const weeklyXpLeaderboardRank =
    userEligibleForLeaderboard && xpGained.xp > 0
      ? await addToWeeklyXpLeaderboard(user, config.leaderboards.weeklyXp, {
          xpGained: xpGained.xp,
          timeTypedSeconds: totalDurationTypedSeconds,
          selectedBadgeId,
          isPremium,
        })
      : -1;

  const dbresult = buildDbResult(completedEvent, user.name, isPb);

  const addedResult = await ResultDAL.addResult(uid, dbresult);
  const resultId = addedResult.insertedId.toHexString();

  if (uploadedEventLog?.slot !== undefined) {
    await saveEventLog(
      completedEvent,
      uploadedEventLog.compressed,
      uploadedEventLog.slot,
      resultId,
    );
  }

  await UserDAL.incrementXp(uid, xpGained.xp);
  await UserDAL.incrementTestActivity(user, completedEvent.timestamp);

  if (isPb) {
    void addLog(
      "user_new_pb",
      `${`${completedEvent.mode} ${completedEvent.mode2}`} ${
        completedEvent.wpm
      } ${completedEvent.acc}% ${completedEvent.rawWpm} ${
        completedEvent.consistency
      }% (${resultId})`,
      uid,
    );
  }

  const data: PostResultResponse = {
    isPb,
    tagPbs,
    insertedId: resultId,
    xp: xpGained.xp,
    dailyXpBonus: xpGained.dailyBonus ?? false,
    xpBreakdown: xpGained.breakdown ?? {},
    streak,
  };

  if (dailyLeaderboardRank !== -1) {
    data.dailyLeaderboardRank = dailyLeaderboardRank;
  }

  if (weeklyXpLeaderboardRank !== -1) {
    data.weeklyXpLeaderboardRank = weeklyXpLeaderboardRank;
  }

  incrementResult(completedEvent, dbresult.isPb);

  return new MonkeyResponse("Result saved", data);
}

function validateCompletedEvent(
  completedEvent: CompletedEvent,
  user: DBUser,
  config: Configuration,
): void {
  if (user.needsToChangeName) {
    throw new MonkeyError(
      403,
      "Please change your name before submitting a result",
    );
  }

  if (isTestTooShort(completedEvent)) {
    const status = MonkeyStatusCodes.TEST_TOO_SHORT;
    throw new MonkeyError(status.code, status.message);
  }

  if (user.lbOptOut !== true && completedEvent.acc < 75) {
    throw new MonkeyError(400, "Accuracy too low");
  }

  if (config.results.objectHashCheckEnabled) {
    const resulthash = completedEvent.hash;
    const objectToHash = omit(completedEvent, ["hash"]);
    const serverhash = objectHash(objectToHash);
    if (serverhash !== resulthash) {
      void addLog(
        "incorrect_result_hash",
        {
          serverhash,
          resulthash,
          result: completedEvent,
        },
        user.uid,
      );
      const status = MonkeyStatusCodes.RESULT_HASH_INVALID;
      throw new MonkeyError(status.code, "Incorrect result hash");
    }
  } else {
    Logger.warning("Object hash check is disabled, skipping hash check");
  }

  if (completedEvent.funbox.length !== new Set(completedEvent.funbox).size) {
    throw new MonkeyError(400, "Duplicate funboxes");
  }

  if (!checkCompatibility(completedEvent.funbox)) {
    throw new MonkeyError(400, "Impossible funbox combination");
  }
}

async function logSuspiciousOrHighWpm(
  completedEvent: CompletedEvent,
  user: DBUser,
): Promise<void> {
  if (user.suspicious && completedEvent.testDuration <= 120) {
    await addImportantLog("suspicious_user_result", completedEvent, user.uid);
  }

  if (
    completedEvent.mode === "time" &&
    (completedEvent.mode2 === "60" || completedEvent.mode2 === "15") &&
    completedEvent.wpm > 250 &&
    user.lbOptOut !== true
  ) {
    await addImportantLog("highwpm_user_result", completedEvent, user.uid);
  }
}

/**
 * Validation: does the data add up? Rejects (463) a result whose fields don't
 * agree with each other, with human limits or with the event log. No autoban.
 */
function anticheatValidateResult(
  req: MonkeyRequest<undefined, AddResultRequest>,
  completedEvent: CompletedEvent,
  user: DBUser,
  uploadedEventLog: UploadedEventLog | undefined,
): void {
  if (!anticheatImplemented()) {
    warnNoAnticheat();
    return;
  }
  const anticheatContext = {
    clientVersion: getClientVersion(req),
    uaStringifiedObject: JSON.stringify(
      new UAParser(req.raw.headers["user-agent"]).getResult(),
    ),
    lbOptOut: user.lbOptOut === true,
  };
  if (isDevEnvironment()) {
    console.log({ result: completedEvent, ...anticheatContext });
  }
  const verdict = validateResult(completedEvent, {
    ...anticheatContext,
    eventLog: uploadedEventLog?.eventLog,
  });
  writeAnticheatLogs(verdict.logs, user.uid);
  if (!verdict.pass) {
    const status = MonkeyStatusCodes.RESULT_DATA_INVALID;
    throw new MonkeyError(status.code, "Result data doesn't make sense");
  } else if (isDevEnvironment()) {
    Logger.success("Result data validated");
  }
}

function getClientVersion(
  req: MonkeyRequest<undefined, AddResultRequest>,
): string {
  return ((req.raw.headers["x-client-version"] as string) ||
    req.raw.headers["client-version"]) as string;
}

/** Throws outside dev; in dev, warns that results go unvalidated. */
function warnNoAnticheat(): void {
  if (!isDevEnvironment()) {
    throw new Error("No anticheat module found");
  }
  Logger.warning(
    "No anticheat module found. Continuing in dev mode, results will not be validated.",
  );
}

/**
 * Sets the result timestamp to server time and rejects results that finished
 * sooner than possible after the previous one (or after account creation).
 */
function checkResultSpacing(
  completedEvent: CompletedEvent,
  user: DBUser,
  lastResultTimestamp: number | null,
): void {
  //dont use - result timestamp is unreliable, can be changed by system time and stuff
  // if (result.timestamp > Math.round(Date.now() / 1000) * 1000 + 10) {
  //   log(
  //     "time_traveler",
  //     {
  //       resultTimestamp: result.timestamp,
  //       serverTimestamp: Math.round(Date.now() / 1000) * 1000 + 10,
  //     },
  //     uid
  //   );
  //   return res.status(400).json({ message: "Time traveler detected" });

  // Abandoned-test time (incompleteTestSeconds/incompleteTests) is client
  // supplied. When a previous result exists it is bounded to real elapsed time
  // by the result-spacing check below. When it does not (new account, or all
  // results deleted) there is nothing to bound it against, so it must not be
  // credited toward timeTyping / XP / leaderboard eligibility.
  if (!isSafeNumber(lastResultTimestamp)) {
    completedEvent.incompleteTestSeconds = 0;
    completedEvent.incompleteTests = [];
  }

  //convert result test duration to miliseconds
  completedEvent.timestamp = Math.floor(Date.now() / 1000) * 1000;

  // Without a previous result, bound the test by account age instead. The
  // grace covers a test finished signed out and saved right after signing up.
  const spacingBase = isSafeNumber(lastResultTimestamp)
    ? lastResultTimestamp
    : user.addedAt - FIRST_RESULT_GRACE_MS;

  //check if now is earlier than last result plus duration (-1 second as a buffer)
  const testDurationMilis = completedEvent.testDuration * 1000;
  const incompleteTestsMilis = completedEvent.incompleteTestSeconds * 1000;
  const earliestPossible =
    spacingBase + testDurationMilis + incompleteTestsMilis;
  const nowNoMilis = Math.floor(Date.now() / 1000) * 1000;
  if (isSafeNumber(spacingBase) && nowNoMilis < earliestPossible - 1000) {
    void addLog(
      "invalid_result_spacing",
      {
        lastTimestamp: lastResultTimestamp,
        addedAt: user.addedAt,
        earliestPossible,
        now: nowNoMilis,
        testDuration: testDurationMilis,
        difference: nowNoMilis - earliestPossible,
      },
      user.uid,
    );
    const status = MonkeyStatusCodes.RESULT_SPACING_INVALID;
    throw new MonkeyError(status.code, "Invalid result spacing");
  }
}

function needsBotCheckForUser(
  completedEvent: CompletedEvent,
  user: DBUser,
): boolean {
  return (
    needsBotCheck(completedEvent) &&
    (user.verified === false || user.verified === undefined) &&
    user.lbOptOut !== true
  );
}

/**
 * Bot detection: the data adds up, but did a human type it? Checks the key
 * timings from the event log of fast time tests up to 2 minutes from
 * unverified users; a fail rejects (465) and autobans.
 */
async function anticheatDetectBot(
  completedEvent: CompletedEvent,
  user: DBUser,
  config: Configuration,
  uploadedEventLog: UploadedEventLog | undefined,
): Promise<void> {
  if (!needsBotCheckForUser(completedEvent, user)) return;
  // decompressEventLogIfUsed already rejected a missing log
  if (uploadedEventLog === undefined) return;
  const { eventLog } = uploadedEventLog;
  const keySpacing = getKeypressSpacing(eventLog);
  const keyDuration = getKeypressDurations(eventLog);
  if (keySpacing.length === 0 || keyDuration.length === 0) {
    const status = MonkeyStatusCodes.MISSING_KEY_DATA;
    throw new MonkeyError(status.code, "Missing key data");
  }
  if (!anticheatImplemented()) {
    warnNoAnticheat();
    return;
  }
  const verdict = detectBot(completedEvent, {
    keySpacing,
    keyDuration,
  });
  writeAnticheatLogs(verdict.logs, user.uid);
  if (!verdict.pass) {
    await recordAutoBan(user, config);
    const status = MonkeyStatusCodes.BOT_DETECTED;
    throw new MonkeyError(status.code, "Possible bot detected");
  }
}

async function recordAutoBan(
  user: DBUser,
  config: Configuration,
): Promise<void> {
  const autoBanConfig = config.users.autoBan;
  if (!autoBanConfig.enabled) return;
  const didUserGetBanned = await UserDAL.recordAutoBanEvent(
    user.uid,
    autoBanConfig.maxCount,
    autoBanConfig.maxHours,
  );
  if (!didUserGetBanned) return;
  const mail = buildMonkeyMail({
    subject: "Banned",
    body: "Your account has been automatically banned for triggering the anticheat system. If you believe this is a mistake, please contact support.",
  });
  await Promise.all([
    UserDAL.addToInbox(user.uid, [mail], config.users.inbox),
    purgeUserFromDailyLeaderboards(user.uid, config.dailyLeaderboards),
    WeeklyXpLeaderboard.purgeUserFromXpLeaderboards(
      user.uid,
      config.leaderboards.weeklyXp,
    ),
  ]);
  user.banned = true;
}

type UploadedEventLog = {
  compressed: CompressedEventLog;
  eventLog: EventLog;
  /** set when the log may become the saved event log */
  slot: SavedEventLogSlot | undefined;
};

/**
 * Decompresses the uploaded event log when the backend uses it: for the bot
 * check, or to be saved. Returns undefined when it doesn't (a log sent anyway
 * is ignored). Rejects a missing log the bot check needs, or one a saved slot
 * needs while `required` is on, and a log that can't be read.
 */
async function decompressEventLogIfUsed(
  req: MonkeyRequest<undefined, AddResultRequest>,
  completedEvent: CompletedEvent,
  user: DBUser,
): Promise<UploadedEventLog | undefined> {
  const { eventLog: compressed } = req.body;
  const savedEventLogConfig = req.ctx.configuration.results.savedEventLog;
  const slot = getSavedEventLogSlot(
    completedEvent,
    canFunboxGetPb(completedEvent),
    savedEventLogConfig,
  );
  const botCheck = needsBotCheckForUser(completedEvent, user);
  if (compressed === undefined) {
    if (botCheck) {
      const status = MonkeyStatusCodes.MISSING_KEY_DATA;
      throw new MonkeyError(status.code, "Missing key data");
    }
    // `required` off lets results from clients that don't send the log yet
    // through (rollout): they are saved without one
    if (slot !== undefined && savedEventLogConfig.required) {
      throw new MonkeyError(
        MonkeyStatusCodes.MISSING_KEY_DATA.code,
        "Event log required",
      );
    }
    return undefined;
  }
  if (!botCheck && slot === undefined) return undefined;

  const { data: eventLog, error } = await tryCatch(
    decompressEventLog(compressed),
  );
  if (error) {
    writeAnticheatLogs(
      [
        {
          event: "result_validation_error_event_log",
          // capped: a ZodError lists every issue, and the log is stored
          message: (getErrorMessage(error) ?? "unknown error").slice(0, 500),
        },
      ],
      completedEvent.uid,
    );
    throw new MonkeyError(
      MonkeyStatusCodes.RESULT_DATA_INVALID.code,
      "Event log invalid",
    );
  }
  return { compressed, eventLog, slot };
}

async function saveEventLog(
  completedEvent: CompletedEvent,
  eventLog: CompressedEventLog,
  slot: SavedEventLogSlot,
  resultId: string,
): Promise<void> {
  // validation already ran: a db error is the only way a qualifying result
  // ends up without a saved log, and it must not fail the save
  const { error } = await tryCatch(
    EventLogsDal.saveIfFaster({
      uid: completedEvent.uid,
      slot,
      wpm: completedEvent.wpm,
      resultId,
      // stored as bytes (marker then gzip): base64 is a third bigger
      eventLog: Buffer.from(eventLog, "base64"),
    }),
  );
  if (error) {
    Logger.error(
      `Failed to save event log for result ${resultId}: ${getErrorMessage(error) ?? "unknown error"}`,
    );
  }
}

async function checkDuplicateResult(
  completedEvent: CompletedEvent,
  user: DBUser,
  config: Configuration,
): Promise<void> {
  if (!config.users.lastHashesCheck.enabled) return;
  const resulthash = completedEvent.hash;
  let lastHashes = user.lastReultHashes ?? [];
  if (lastHashes.includes(resulthash)) {
    void addLog(
      "duplicate_result",
      {
        lastHashes,
        resulthash,
        result: completedEvent,
      },
      user.uid,
    );
    const status = MonkeyStatusCodes.DUPLICATE_RESULT;
    throw new MonkeyError(status.code, "Duplicate result");
  }
  lastHashes.unshift(resulthash);
  const maxHashes = config.users.lastHashesCheck.maxHashes;
  if (lastHashes.length > maxHashes) {
    lastHashes = lastHashes.slice(0, maxHashes);
  }
  await UserDAL.updateLastHashes(user.uid, lastHashes);
}

function updateBananasAndDiscordRole(
  completedEvent: CompletedEvent,
  user: DBUser,
  isPb: boolean,
): void {
  if (completedEvent.mode !== "time" || completedEvent.mode2 !== "60") return;
  void UserDAL.incrementBananas(user.uid, completedEvent.wpm);
  if (
    isPb &&
    user.discordId !== undefined &&
    user.discordId !== "" &&
    user.lbOptOut !== true
  ) {
    void GeorgeQueue.updateDiscordRole(user.discordId, completedEvent.wpm);
  }
}

/** Awards the discord role for auto-role challenges; otherwise drops the challenge from the result. */
function handleChallenge(completedEvent: CompletedEvent, user: DBUser): void {
  if (
    completedEvent.challenge !== null &&
    completedEvent.challenge !== undefined &&
    autoRoleChallengeNames.has(completedEvent.challenge) &&
    user.discordId !== undefined &&
    user.discordId !== ""
  ) {
    void GeorgeQueue.awardChallenge(user.discordId, completedEvent.challenge);
  } else {
    delete completedEvent.challenge;
  }
}

/** Updates user and public typing stats; returns seconds typed (incl. incomplete tests, minus afk). */
function updateTypingStats(
  uid: string,
  completedEvent: CompletedEvent,
): number {
  const afk = completedEvent.afkDuration ?? 0;
  const totalDurationTypedSeconds =
    completedEvent.testDuration + completedEvent.incompleteTestSeconds - afk;
  void UserDAL.updateTypingStats(
    uid,
    completedEvent.restartCount,
    totalDurationTypedSeconds,
  );
  void PublicDAL.updateStats(
    completedEvent.restartCount,
    totalDurationTypedSeconds,
  );
  return totalDurationTypedSeconds;
}

async function isUserEligibleForLeaderboard(user: DBUser): Promise<boolean> {
  const minTimeTyping = (await getCachedConfiguration(true)).leaderboards
    .minTimeTyping;

  return (
    user.banned !== true &&
    user.lbOptOut !== true &&
    (isDevEnvironment() || (user.timeTyping ?? 0) > minTimeTyping)
  );
}

/** Returns the daily leaderboard rank, or -1 if there is no leaderboard for this mode. */
async function addToDailyLeaderboard(
  completedEvent: CompletedEvent,
  user: DBUser,
  dailyLeaderboardsConfig: Configuration["dailyLeaderboards"],
  selectedBadgeId: number | undefined,
  isPremium: true | undefined,
): Promise<number> {
  const dailyLeaderboard = getDailyLeaderboard(
    completedEvent.language,
    completedEvent.mode,
    completedEvent.mode2,
    dailyLeaderboardsConfig,
  );
  if (!dailyLeaderboard) return -1;

  incrementDailyLeaderboard(
    completedEvent.mode,
    completedEvent.mode2,
    completedEvent.language,
  );
  const rank = await dailyLeaderboard.addResult(
    {
      name: user.name,
      wpm: completedEvent.wpm,
      raw: completedEvent.rawWpm,
      acc: completedEvent.acc,
      consistency: completedEvent.consistency,
      timestamp: completedEvent.timestamp,
      uid: user.uid,
      discordAvatar: user.discordAvatar,
      discordId: user.discordId,
      badgeId: selectedBadgeId,
      isPremium,
    },
    dailyLeaderboardsConfig,
  );
  if (rank >= 1 && rank <= 10 && completedEvent.testDuration <= 120) {
    const now = Date.now();
    const reset = getCurrentDayTimestamp();
    const limit = 6 * 60 * 60 * 1000;
    if (now - reset >= limit) {
      await addLog("daily_leaderboard_top_10_result", completedEvent, user.uid);
    }
  }
  return rank;
}

async function awardStreakBadgeIfEarned(
  user: DBUser,
  streak: number,
  config: Configuration,
): Promise<void> {
  const badgeWaitingInInbox = (
    user.inbox?.flatMap((i) =>
      (i.rewards ?? []).map((r) => (r.type === "badge" ? r.item.id : null)),
    ) ?? []
  ).includes(14);

  const shouldGetBadge =
    streak >= 365 &&
    user.inventory?.badges?.find((b) => b.id === 14) === undefined &&
    !badgeWaitingInInbox;

  if (!shouldGetBadge) return;
  const mail = buildMonkeyMail({
    subject: "Badge",
    body: "Congratulations for reaching a 365 day streak! You have been awarded a special badge. Now, go touch some grass.",
    rewards: [
      {
        type: "badge",
        item: {
          id: 14,
        },
      },
    ],
  });
  await UserDAL.addToInbox(user.uid, [mail], config.users.inbox);
}

function assertValidXp(
  xpGained: XpResult,
  completedEvent: CompletedEvent,
  uid: string,
): void {
  if (isNaN(xpGained.xp)) {
    throw new MonkeyError(
      500,
      "Calculated XP is NaN",
      JSON.stringify({
        xpGained,
        result: completedEvent,
      }),
      uid,
    );
  }

  if (xpGained.xp < 0) {
    throw new MonkeyError(
      500,
      "Calculated XP is negative",
      JSON.stringify({
        xpGained,
        result: completedEvent,
      }),
      uid,
    );
  }
}

/** Returns the weekly xp leaderboard rank, or -1 if the leaderboard is disabled. */
async function addToWeeklyXpLeaderboard(
  user: DBUser,
  weeklyXpLeaderboardConfig: Configuration["leaderboards"]["weeklyXp"],
  options: {
    xpGained: number;
    timeTypedSeconds: number;
    selectedBadgeId: number | undefined;
    isPremium: true | undefined;
  },
): Promise<number> {
  const weeklyXpLeaderboard = WeeklyXpLeaderboard.get(
    weeklyXpLeaderboardConfig,
  );
  if (!weeklyXpLeaderboard) return -1;
  return weeklyXpLeaderboard.addResult(weeklyXpLeaderboardConfig, {
    entry: {
      uid: user.uid,
      name: user.name,
      discordAvatar: user.discordAvatar,
      discordId: user.discordId,
      badgeId: options.selectedBadgeId,
      lastActivityTimestamp: Date.now(),
      isPremium: options.isPremium,
      timeTypedSeconds: options.timeTypedSeconds,
    },
    xpGained: options.xpGained,
  });
}

type XpResult = {
  xp: number;
  dailyBonus?: boolean;
  breakdown?: XpBreakdown;
};

function writeAnticheatLogs(logs: AnticheatLog[], uid: string): void {
  for (const log of logs) {
    const write = log.important === true ? addImportantLog : addLog;
    void write(log.event, log.message, uid);
  }
}

async function calculateXp(
  result: CompletedEvent,
  xpConfiguration: Configuration["users"]["xp"],
  lastResultTimestamp: number | null,
  currentTotalXp: number,
  streak: number,
): Promise<XpResult> {
  const {
    mode,
    acc,
    testDuration,
    incompleteTestSeconds,
    incompleteTests,
    afkDuration,
    charStats,
    punctuation,
    numbers,
    funbox: resultFunboxes,
  } = result;

  const {
    enabled,
    gainMultiplier,
    maxDailyBonus,
    minDailyBonus,
    funboxBonus: funboxBonusConfiguration,
  } = xpConfiguration;

  if (mode === "zen" || !enabled) {
    return {
      xp: 0,
    };
  }

  const breakdown: XpBreakdown = {};

  const baseXp = Math.round((testDuration - afkDuration) * 2);
  breakdown.base = baseXp;

  let modifier = 1;

  const correctedEverything = charStats
    .slice(1)
    .every((charStat: number) => charStat === 0);

  if (acc === 100) {
    modifier += 0.5;
    breakdown.fullAccuracy = Math.round(baseXp * 0.5);
  } else if (correctedEverything) {
    // corrected everything bonus
    modifier += 0.25;
    breakdown.corrected = Math.round(baseXp * 0.25);
  }

  if (mode === "quote") {
    // real sentences bonus
    modifier += 0.5;
    breakdown.quote = Math.round(baseXp * 0.5);
  } else {
    // punctuation bonus
    if (punctuation) {
      modifier += 0.4;
      breakdown.punctuation = Math.round(baseXp * 0.4);
    }
    if (numbers) {
      modifier += 0.1;
      breakdown.numbers = Math.round(baseXp * 0.1);
    }
  }

  if (funboxBonusConfiguration > 0 && resultFunboxes.length !== 0) {
    const funboxModifier = resultFunboxes.reduce((sum, funboxName) => {
      const funbox = getFunbox(funboxName);
      const difficultyLevel = funbox?.difficultyLevel ?? 0;
      return sum + Math.max(difficultyLevel * funboxBonusConfiguration, 0);
    }, 0);

    if (funboxModifier > 0) {
      modifier += funboxModifier;
      breakdown.funbox = Math.round(baseXp * funboxModifier);
    }
  }

  if (xpConfiguration.streak.enabled) {
    const streakModifier = parseFloat(
      mapRange(
        streak,
        0,
        xpConfiguration.streak.maxStreakDays,
        0,
        xpConfiguration.streak.maxStreakMultiplier,
        true,
      ).toFixed(1),
    );

    if (streakModifier > 0) {
      modifier += streakModifier;
      breakdown.streak = Math.round(baseXp * streakModifier);
    }
  }

  let incompleteXp = 0;
  if (incompleteTests !== undefined && incompleteTests.length > 0) {
    incompleteTests.forEach((it: { acc: number; seconds: number }) => {
      let mod = (it.acc - 50) / 50;
      if (mod < 0) mod = 0;
      incompleteXp += Math.round(it.seconds * mod);
    });
    breakdown.incomplete = incompleteXp;
  } else if (incompleteTestSeconds && incompleteTestSeconds > 0) {
    incompleteXp = Math.round(incompleteTestSeconds);
    breakdown.incomplete = incompleteXp;
  }

  const accuracyModifier = (acc - 50) / 50;

  let dailyBonus = 0;
  if (isSafeNumber(lastResultTimestamp)) {
    const lastResultDay = getStartOfDayTimestamp(lastResultTimestamp);
    const today = getCurrentDayTimestamp();
    if (lastResultDay !== today) {
      const proportionalXp = Math.round(currentTotalXp * 0.05);
      dailyBonus = Math.max(
        Math.min(maxDailyBonus, proportionalXp),
        minDailyBonus,
      );
      breakdown.daily = dailyBonus;
    }
  }

  const xpWithModifiers = Math.round(baseXp * modifier);

  const xpAfterAccuracy = Math.round(xpWithModifiers * accuracyModifier);
  breakdown.accPenalty = xpWithModifiers - xpAfterAccuracy;

  const totalXp =
    Math.round((xpAfterAccuracy + incompleteXp) * gainMultiplier) + dailyBonus;

  if (gainMultiplier !== 1) {
    // breakdown.push([
    //   "configMultiplier",
    //   Math.round((xpAfterAccuracy + incompleteXp) * (gainMultiplier - 1)),
    // ]);
    breakdown.configMultiplier = gainMultiplier;
  }

  const isAwardingDailyBonus = dailyBonus > 0;

  return {
    xp: totalXp,
    dailyBonus: isAwardingDailyBonus,
    breakdown,
  };
}
