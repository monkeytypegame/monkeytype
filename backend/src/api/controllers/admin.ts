import {
  AddLinkRequest,
  AddPsaRequest,
  AdminDeleteUserRequest,
  AdminIdParams,
  AdminPageQuery,
  AdminResultParams,
  AdminUidParams,
  DeletePersonalBestRequest,
  DeleteReportsRequest,
  AddToolRequest,
  AdminLogEntry,
  FindUsersByEmailRequest,
  GetSystemResponse,
  GetToolsResponse,
  FindUsersQuery,
  FindUsersResponse,
  GetAdminUserResponse,
  GetAuditLogResponse,
  GetErrorsResponse,
  GetLinksResponse,
  GetReportsResponse,
  GetUserConfigResponse,
  GetUserLoginResponse,
  GetUserLogsQuery,
  GetUserLogsResponse,
  GetUserResultsQuery,
  GetUserResultsResponse,
  HandleReportsRequest,
  InspectResultResponse,
  LinkParams,
  ReportGroup,
  ResetNameResponse,
  SendMailRequest,
  SendRewardsRequest,
  SetBannedRequest,
  SetCanReportRequest,
  SetEmailRequest,
  SetNoteRequest,
  DeployOptionsRequest,
  DeployRequest,
  DeployTargetSchema,
  GetDeploysResponse,
  PasskeyOptionsResponse,
} from "@monkeytype/contracts/admin";
import { PatchConfigurationRequest } from "@monkeytype/contracts/configuration";
import { isCompressedEventLog } from "@monkeytype/event-log/compress";
import { Language } from "@monkeytype/schemas/languages";
import { median } from "@monkeytype/util/numbers";
import { tryCatch } from "@monkeytype/util/trycatch";
import { randomBytes } from "crypto";
import { UserRecord } from "firebase-admin/auth";
import * as AdminAuditDal from "../../dal/admin-audit";
import * as ConfigDal from "../../dal/config";
import * as ConnectionsDal from "../../dal/connections";
import * as ErrorsDal from "../../dal/errors";
import * as EventLogsDal from "../../dal/event-logs";
import { addImportantLog, getUserLogs as getLogs } from "../../dal/logs";
import * as PsaDal from "../../dal/psa";
import * as QuoteRatingsDal from "../../dal/quote-ratings";
import * as ReportDal from "../../dal/report";
import * as ResultDal from "../../dal/result";
import * as AdminToolsDal from "../../dal/admin-tools";
import * as ShortLinksDal from "../../dal/short-links";
import * as UserDal from "../../dal/user";
import { handleReports as handleReportsAndNotify } from "../../services/reports";
import { setUserBanned } from "../../services/user-ban";
import { deleteUserAccount } from "../../services/user-deletion";
import * as AuthUtil from "../../utils/auth";
import MonkeyError, { isFirebaseError } from "../../utils/error";
import { omit, replaceObjectId, replaceObjectIds } from "../../utils/misc";
import { buildMonkeyMail } from "../../utils/monkey-mail";
import {
  canSeePrivateData,
  HIDDEN,
  hidePrivateData,
} from "../../utils/private-data";
import { MonkeyResponse } from "../../utils/monkey-response";
import { addAuditEntry, RecordChanges } from "../admin-audit";
import { MonkeyRequest } from "../types";
import { applyConfiguration } from "./configuration";
import { version } from "../../version";
import * as Deploys from "../../services/deploys";
import * as SystemStatus from "../../services/system-status";
import { assertConfirmed, startConfirmation } from "./admin-access";

// --- users ---

export async function findUsers(
  req: MonkeyRequest<FindUsersQuery>,
): Promise<FindUsersResponse> {
  const { value, partial } = req.query;
  return new MonkeyResponse(
    "Users retrieved",
    partial
      ? await UserDal.findUsersByPartOfName(value)
      : await UserDal.findUsers(["name", "discordId", "uid"], value),
  );
}

export async function findUsersByEmail(
  req: MonkeyRequest<undefined, FindUsersByEmailRequest>,
): Promise<FindUsersResponse> {
  const { value, partial } = req.body;
  const users = partial
    ? await UserDal.findUsersByPartOfEmail(value)
    : await UserDal.findUsers(["email"], value);
  // tells whose email it is, so it's logged, but without the email
  void addAuditEntry(req.ctx, {
    action: "findUsersByEmail",
    success: true,
    target: users.slice(0, 10).map((it) => it.uid),
    changes: [{ field: "found", to: users.length }],
  });
  return new MonkeyResponse("Users retrieved", users);
}

export async function getUser(
  req: MonkeyRequest<undefined, undefined, AdminUidParams>,
): Promise<GetAdminUserResponse> {
  const { uid } = req.params;
  const [user, eventLogs] = await Promise.all([
    UserDal.getPartialUser(uid, "admin panel", [
      "uid",
      "name",
      "banned",
      "discordId",
      "discordAvatar",
      "email",
      "addedAt",
      "startedTests",
      "completedTests",
      "timeTyping",
      "streak",
      "xp",
      "lbOptOut",
      "verified",
      "needsToChangeName",
      "inventory",
      "premium",
      "personalBests",
      "profileDetails",
      "canReport",
      "note",
      "nameHistory",
    ]),
    EventLogsDal.getSlots(uid),
  ]);

  const { profileDetails, canReport, note, nameHistory } = user;
  const showPrivate = canSeePrivateData(req.ctx);
  return new MonkeyResponse("User retrieved", {
    uid: user.uid,
    name: user.name,
    banned: user.banned,
    discordId: user.discordId,
    discordAvatar: user.discordAvatar,
    email: showPrivate ? user.email : undefined,
    addedAt: user.addedAt,
    startedTests: user.startedTests,
    completedTests: user.completedTests,
    timeTyping: user.timeTyping,
    streak:
      showPrivate || user.streak === undefined
        ? user.streak
        : // tells the timezone
          { ...user.streak, hourOffset: undefined },
    xp: user.xp,
    lbOptOut: user.lbOptOut,
    verified: user.verified,
    needsToChangeName: user.needsToChangeName,
    inventory: user.inventory,
    premium: user.premium,
    personalBests: user.personalBests,
    profile: {
      bio: profileDetails?.bio,
      keyboard: profileDetails?.keyboard,
      ...profileDetails?.socialProfiles,
    },
    canReport: canReport !== false,
    note: hidePrivateData(req.ctx, note ?? ""),
    nameHistory: showPrivate ? (nameHistory ?? []) : [],
    eventLogs,
  });
}

export async function getUserLogin(
  req: MonkeyRequest<undefined, undefined, AdminUidParams>,
): Promise<GetUserLoginResponse> {
  const { uid } = req.params;
  const { email } = await UserDal.getPartialUser(uid, "admin panel login", [
    "email",
  ]);
  const login = await AuthUtil.getAuthUser(uid);

  const data = {
    email,
    login:
      login === null
        ? null
        : {
            email: login.email,
            emailVerified: login.emailVerified,
            disabled: login.disabled,
            createdAt: toTimestamp(login.metadata.creationTime),
            lastLoginAt: toTimestamp(login.metadata.lastSignInTime),
            methods: login.providerData.map((it) => ({
              id: it.providerId,
              email: it.email,
            })),
          },
  };
  return new MonkeyResponse("Login retrieved", hidePrivateData(req.ctx, data));
}

function toTimestamp(date: string | undefined): number | undefined {
  const timestamp = Date.parse(date ?? "");
  return isNaN(timestamp) ? undefined : timestamp;
}

export async function getUserConfig(
  req: MonkeyRequest<undefined, undefined, AdminUidParams>,
): Promise<GetUserConfigResponse> {
  const saved = await ConfigDal.getConfig(req.params.uid);
  const config = saved?.config ?? null;
  if (config === null || canSeePrivateData(req.ctx)) {
    return new MonkeyResponse("Config retrieved", config);
  }
  // can be a link to a personal picture
  const { customBackground: _, ...rest } = config;
  return new MonkeyResponse("Config retrieved", rest);
}

export async function getUserLogs(
  req: MonkeyRequest<GetUserLogsQuery, undefined, AdminUidParams>,
): Promise<GetUserLogsResponse> {
  const logs = await getLogs(req.params.uid, req.query);
  return new MonkeyResponse(
    "Logs retrieved",
    logs.map(({ _id, timestamp, event, message, important }) => ({
      _id: _id.toHexString(),
      timestamp,
      event,
      message: hideLogMessage(req.ctx, event, message),
      important,
    })),
  );
}

function hideLogMessage(
  ctx: MonkeyRequest["ctx"],
  event: string,
  message: AdminLogEntry["message"],
): AdminLogEntry["message"] {
  // has the old name
  return event === "user_name_updated" && !canSeePrivateData(ctx)
    ? HIDDEN
    : hidePrivateData(ctx, message);
}

export async function setBanned(
  req: MonkeyRequest<undefined, SetBannedRequest, AdminUidParams>,
  recordChanges: RecordChanges,
): Promise<MonkeyResponse> {
  const { uid } = req.params;
  const { banned } = req.body;
  const user = await UserDal.getPartialUser(uid, "set banned", [
    "banned",
    "discordId",
  ]);

  await setUserBanned(
    { uid, discordId: user.discordId },
    banned,
    req.ctx.configuration,
    () =>
      recordChanges([
        { field: "banned", from: user.banned ?? false, to: banned },
      ]),
  );
  return new MonkeyResponse(banned ? "User banned" : "User unbanned", null);
}

export async function setCanReport(
  req: MonkeyRequest<undefined, SetCanReportRequest, AdminUidParams>,
  recordChanges: RecordChanges,
): Promise<MonkeyResponse> {
  const { uid } = req.params;
  const { canReport } = req.body;
  const user = await UserDal.getPartialUser(uid, "set can report", [
    "canReport",
  ]);

  await UserDal.setCanReport(uid, canReport);
  recordChanges([
    { field: "canReport", from: user.canReport !== false, to: canReport },
  ]);
  return new MonkeyResponse(
    canReport ? "User can report" : "User can't report anymore",
    null,
  );
}

export async function setNote(
  req: MonkeyRequest<undefined, SetNoteRequest, AdminUidParams>,
  recordChanges: RecordChanges,
): Promise<MonkeyResponse> {
  const { uid } = req.params;
  const { note } = req.body;
  const user = await UserDal.getPartialUser(uid, "set note", ["note"]);
  // they edit what they see, which would overwrite what is hidden
  if (hidePrivateData(req.ctx, user.note) !== user.note) {
    throw new MonkeyError(
      409,
      "This note has private details, only an owner can edit it",
    );
  }

  await UserDal.setNote(uid, note);
  recordChanges([{ field: "note", from: user.note ?? "", to: note }]);
  return new MonkeyResponse("Note saved", null);
}

export async function resetName(
  req: MonkeyRequest<undefined, undefined, AdminUidParams>,
  recordChanges: RecordChanges,
): Promise<ResetNameResponse> {
  const { uid } = req.params;
  const user = await UserDal.getPartialUser(uid, "reset name", ["name"]);
  const name = `user${randomBytes(5).toString("hex")}`;

  await UserDal.updateName(uid, name, user.name);
  recordChanges([{ field: "name", from: user.name, to: name }]);
  // updating the name clears it
  await UserDal.flagForNameChange(uid);
  await ConnectionsDal.updateName(uid, name);
  void addImportantLog(
    "user_name_updated",
    `name reset from ${user.name} to ${name}`,
    uid,
  );

  const mail = buildMonkeyMail({
    subject: "Name reset",
    body: "Your name has been reset due to being offensive or inappropriate. You can change your name in the settings page.",
  });
  await UserDal.addToInbox(uid, [mail], req.ctx.configuration.users.inbox);
  return new MonkeyResponse("Name reset", { name });
}

export async function sendMail(
  req: MonkeyRequest<undefined, SendMailRequest, AdminUidParams>,
  recordChanges: RecordChanges,
): Promise<MonkeyResponse> {
  return await sendToInbox(req, recordChanges);
}

export async function sendRewards(
  req: MonkeyRequest<undefined, SendRewardsRequest, AdminUidParams>,
  recordChanges: RecordChanges,
): Promise<MonkeyResponse> {
  return await sendToInbox(req, recordChanges);
}

async function sendToInbox(
  req: MonkeyRequest<
    undefined,
    SendMailRequest & Partial<SendRewardsRequest>,
    AdminUidParams
  >,
  recordChanges: RecordChanges,
): Promise<MonkeyResponse> {
  const { uid } = req.params;
  const { subject, body, rewards } = req.body;
  const inbox = req.ctx.configuration.users.inbox;
  if (!inbox.enabled) throw new MonkeyError(503, "The inbox is disabled");
  // throws if the user doesn't exist
  await UserDal.getPartialUser(uid, "send mail", ["uid"]);

  await UserDal.addToInbox(
    uid,
    [buildMonkeyMail({ subject, body, rewards })],
    inbox,
  );
  recordChanges([
    { field: "subject", to: subject },
    { field: "body", to: body },
    ...(rewards !== undefined ? [{ field: "rewards", to: rewards }] : []),
  ]);
  return new MonkeyResponse("Message sent", null);
}

export async function deletePersonalBest(
  req: MonkeyRequest<undefined, DeletePersonalBestRequest, AdminUidParams>,
  recordChanges: RecordChanges,
): Promise<MonkeyResponse> {
  const { mode, mode2, wpm, timestamp } = req.body;
  const deleted = await UserDal.deletePersonalBest(
    req.params.uid,
    mode,
    mode2,
    { wpm, timestamp },
  );
  if (!deleted) throw new MonkeyError(404, "Personal best not found");

  recordChanges([{ field: `${mode} ${mode2}`, from: { wpm, timestamp } }]);
  return new MonkeyResponse("Personal best deleted", null);
}

export async function setEmail(
  req: MonkeyRequest<undefined, SetEmailRequest, AdminUidParams>,
  recordChanges: RecordChanges,
): Promise<MonkeyResponse> {
  const { uid } = req.params;
  const email = req.body.email.toLowerCase();
  const user = await UserDal.getPartialUser(uid, "set email", ["email"]);

  const sameEmail = await UserDal.findUsers(["email"], email);
  if (sameEmail.some((it) => it.uid !== uid)) throw emailInUse();
  await getExistingAuthUser(uid);

  try {
    await AuthUtil.updateUserEmail(uid, email);
  } catch (e) {
    if (isFirebaseError(e) && e.code === "auth/email-already-exists") {
      throw emailInUse();
    }
    throw e;
  }
  await UserDal.updateEmail(uid, email);
  recordChanges([{ field: "email", from: user.email, to: email }]);
  void addImportantLog(
    "user_email_updated",
    `changed email from ${user.email} to ${email}`,
    uid,
  );
  const { error } = await tryCatch(AuthUtil.revokeTokensByUid(uid));
  if (error) {
    throw new MonkeyError(
      500,
      "Email changed, but they're still signed in. Sign them out everywhere",
      // a stack would hide the message
      undefined,
      uid,
    );
  }
  return new MonkeyResponse("Email changed", null);
}

function emailInUse(): MonkeyError {
  return new MonkeyError(
    409,
    "The email address is already in use by another account",
  );
}

async function getExistingAuthUser(uid: string): Promise<UserRecord> {
  const user = await AuthUtil.getAuthUser(uid);
  if (user === null) throw new MonkeyError(404, "User has no login");
  return user;
}

export async function sendPasswordReset(
  req: MonkeyRequest<undefined, undefined, AdminUidParams>,
): Promise<MonkeyResponse> {
  const { email } = await getExistingAuthUser(req.params.uid);
  if (email === undefined) throw new MonkeyError(409, "User has no email");

  await AuthUtil.sendPasswordResetEmail(email);
  return new MonkeyResponse("Password reset email sent", null);
}

export async function addPassword(
  req: MonkeyRequest<undefined, undefined, AdminUidParams>,
): Promise<MonkeyResponse> {
  const { uid } = req.params;
  const { email, providerData } = await getExistingAuthUser(uid);
  if (email === undefined) throw new MonkeyError(409, "User has no email");
  if (providerData.some((it) => it.providerId === "password")) {
    throw new MonkeyError(409, "User already has password login");
  }

  await AuthUtil.addRandomPassword(uid);
  const { error } = await tryCatch(AuthUtil.sendPasswordResetEmail(email));
  if (error) {
    throw new MonkeyError(
      500,
      "Password added, but the email failed. Send a password reset",
      // a stack would hide the message
      undefined,
      uid,
    );
  }
  return new MonkeyResponse("Password added and reset email sent", null);
}

export async function removeGoogleLogin(
  req: MonkeyRequest<undefined, undefined, AdminUidParams>,
): Promise<MonkeyResponse> {
  const { uid } = req.params;
  const { providerData } = await getExistingAuthUser(uid);
  if (!providerData.some((it) => it.providerId === "google.com")) {
    throw new MonkeyError(409, "User has no google login");
  }
  if (providerData.length === 1) {
    throw new MonkeyError(
      409,
      "Google is the only way this user can sign in, add a password first",
    );
  }

  await AuthUtil.unlinkProvider(uid, "google.com");
  return new MonkeyResponse("Google login removed", null);
}

export async function signOutUser(
  req: MonkeyRequest<undefined, undefined, AdminUidParams>,
): Promise<MonkeyResponse> {
  const { uid } = await getExistingAuthUser(req.params.uid);
  await AuthUtil.revokeTokensByUid(uid);
  return new MonkeyResponse("User signed out everywhere", null);
}

export async function resetUserConfig(
  req: MonkeyRequest<undefined, undefined, AdminUidParams>,
): Promise<MonkeyResponse> {
  await ConfigDal.deleteConfig(req.params.uid);
  return new MonkeyResponse("Config reset", null);
}

export async function clearStreakHourOffset(
  req: MonkeyRequest<undefined, undefined, AdminUidParams>,
  recordChanges: RecordChanges,
): Promise<MonkeyResponse> {
  const { uid } = req.params;
  const { streak } = await UserDal.getPartialUser(uid, "clear streak offset", [
    "streak",
  ]);

  await UserDal.clearStreakHourOffset(uid);
  recordChanges([{ field: "streak.hourOffset", from: streak?.hourOffset }]);
  void addImportantLog("admin_streak_hour_offset_cleared_by", {}, uid);
  return new MonkeyResponse("Streak hour offset cleared", null);
}

export async function deleteUser(
  req: MonkeyRequest<undefined, AdminDeleteUserRequest, AdminUidParams>,
  recordChanges: RecordChanges,
): Promise<MonkeyResponse> {
  const { uid } = req.params;
  const { data: user, error } = await tryCatch(
    UserDal.getPartialUser(uid, "delete user", ["name"]),
  );
  // it can fail halfway, when the user is already gone. Trying again then
  // deletes what is left
  const isGone = error instanceof MonkeyError && error.status === 404;
  if (error && !isGone) throw error;
  if (user && user.name !== req.body.confirmName) {
    throw new MonkeyError(409, "The name does not match");
  }

  if (user) recordChanges([{ field: "name", from: user.name }]);
  await deleteUserAccount(uid, req.ctx.configuration);
  void addImportantLog(
    "user_deleted_by_admin",
    user?.name ?? "already deleted in part",
    uid,
  );
  return new MonkeyResponse("User deleted", null);
}

// --- results ---

export async function getUserResults(
  req: MonkeyRequest<GetUserResultsQuery, undefined, AdminUidParams>,
): Promise<GetUserResultsResponse> {
  const results = await ResultDal.getResults(req.params.uid, req.query);
  return new MonkeyResponse("Results retrieved", replaceObjectIds(results));
}

export async function inspectResult(
  req: MonkeyRequest<undefined, undefined, AdminResultParams>,
): Promise<InspectResultResponse> {
  const { uid, resultId } = req.params;
  const [result, { name }, saved] = await Promise.all([
    ResultDal.getResult(uid, resultId),
    UserDal.getPartialUser(uid, "inspect result", ["name"]),
    EventLogsDal.getByResultId(uid, resultId),
  ]);
  const similar = await ResultDal.getSimilarResults(uid, result);

  const data = saved && Buffer.from(saved.eventLog.buffer).toString("base64");
  // only a log stored before the marker existed lacks it
  if (data !== null && !isCompressedEventLog(data)) {
    throw new MonkeyError(500, "Saved event log has no marker", undefined, uid);
  }

  const summarize = (
    field: "wpm" | "acc" | "consistency" | "keyConsistency",
  ): { median: number; max: number } => {
    // old results lack some of them
    const values = similar.map((it) => it[field]).filter((it) => it >= 0);
    return values.length === 0
      ? { median: 0, max: 0 }
      : { median: median(values), max: Math.max(...values) };
  };

  return new MonkeyResponse("Result retrieved", {
    userName: name,
    // the name at the time, which can be an old one
    result: omit(replaceObjectId(result), ["name"]),
    typical:
      similar.length === 0
        ? null
        : {
            count: similar.length,
            wpm: summarize("wpm"),
            acc: summarize("acc"),
            consistency: summarize("consistency"),
            keyConsistency: summarize("keyConsistency"),
          },
    eventLog: saved && data !== null ? { slot: saved.slot, data } : null,
  });
}

export async function deleteResult(
  req: MonkeyRequest<undefined, undefined, AdminResultParams>,
  recordChanges: RecordChanges,
): Promise<MonkeyResponse> {
  const { uid, resultId } = req.params;
  // first, so that it can be tried again if something fails
  await EventLogsDal.deleteByResultId(uid, resultId);
  const { wpm, acc, mode, mode2, timestamp } = await ResultDal.deleteResult(
    uid,
    resultId,
  );
  recordChanges([
    { field: "result", from: { wpm, acc, mode, mode2, timestamp } },
  ]);
  return new MonkeyResponse("Result deleted", null);
}

// --- reports ---

export async function getReports(
  req: MonkeyRequest,
): Promise<GetReportsResponse> {
  const reports = await ReportDal.getAllReports();

  const groups = new Map<string, ReportGroup>();
  for (const report of reports) {
    const { id, type, timestamp, uid, contentId, reason, comment } = report;
    const key = `${type} ${contentId}`;
    const group = groups.get(key) ?? { type, contentId, reports: [] };
    group.reports.push({
      id,
      type,
      timestamp,
      uid,
      contentId,
      reason,
      comment: hidePrivateData(req.ctx, comment),
    });
    groups.set(key, group);
  }

  const list = [...groups.values()];
  const names = await UserDal.getNames(
    list.filter((it) => it.type === "user").map((it) => it.contentId),
  );
  await Promise.all(
    list.map(async (group) => {
      if (group.type === "user") {
        group.userName = names.get(group.contentId);
      } else {
        group.rating = await getQuoteRating(group.contentId);
      }
    }),
  );

  return new MonkeyResponse(
    "Reports retrieved",
    list.sort((a, b) => b.reports.length - a.reports.length),
  );
}

async function getQuoteRating(
  contentId: string,
): Promise<ReportGroup["rating"]> {
  // like english-123
  const separator = contentId.lastIndexOf("-");
  const quoteId = Number(contentId.slice(separator + 1));
  if (separator === -1 || isNaN(quoteId)) return undefined;

  const rating = await QuoteRatingsDal.get(
    quoteId,
    contentId.slice(0, separator) as Language,
  );
  return rating === null
    ? undefined
    : { average: rating.average, ratings: rating.ratings };
}

export async function handleReports(
  req: MonkeyRequest<undefined, HandleReportsRequest>,
  recordChanges: RecordChanges,
): Promise<MonkeyResponse> {
  const { reportIds, accept, reason } = req.body;
  await handleReportsAndNotify(
    reportIds.map((reportId) => ({
      reportId,
      reason: reason === "" ? undefined : reason,
    })),
    accept,
    req.ctx.configuration.users.inbox,
  );
  recordChanges([{ field: "accepted", to: accept }]);
  return new MonkeyResponse(
    accept ? "Reports approved" : "Reports denied",
    null,
  );
}

export async function deleteReports(
  req: MonkeyRequest<undefined, DeleteReportsRequest>,
): Promise<MonkeyResponse> {
  await ReportDal.deleteReports(req.body.reportIds);
  return new MonkeyResponse("Reports deleted", null);
}

// --- psas, links, errors, configuration, audit ---

export async function addPsa(
  req: MonkeyRequest<undefined, AddPsaRequest>,
  recordChanges: RecordChanges,
): Promise<MonkeyResponse> {
  const { message, level, sticky } = req.body;
  await PsaDal.add({ message, level, sticky, date: Date.now() });
  recordChanges([{ field: "psa", to: { message, level, sticky } }]);
  return new MonkeyResponse("PSA added", null);
}

export async function deletePsa(
  req: MonkeyRequest<undefined, undefined, AdminIdParams>,
  recordChanges: RecordChanges,
): Promise<MonkeyResponse> {
  const { message, level, sticky } = await PsaDal.remove(req.params.id);
  recordChanges([{ field: "psa", from: { message, level, sticky } }]);
  return new MonkeyResponse("PSA deleted", null);
}

export async function getLinks(_req: MonkeyRequest): Promise<GetLinksResponse> {
  return new MonkeyResponse("Links retrieved", await ShortLinksDal.getAll());
}

export async function addLink(
  req: MonkeyRequest<undefined, AddLinkRequest>,
  recordChanges: RecordChanges,
): Promise<MonkeyResponse> {
  const { path, target, serverSide } = req.body;
  await ShortLinksDal.add({ path, target, serverSide });
  recordChanges([{ field: path, to: { target, serverSide } }]);
  return new MonkeyResponse("Link added", null);
}

export async function deleteLink(
  req: MonkeyRequest<undefined, undefined, LinkParams>,
  recordChanges: RecordChanges,
): Promise<MonkeyResponse> {
  const { path } = req.params;
  const { target, serverSide } = await ShortLinksDal.remove(path);
  recordChanges([
    { field: path, from: { target, serverSide: serverSide ?? false } },
  ]);
  return new MonkeyResponse("Link deleted", null);
}

export async function getSystem(
  req: MonkeyRequest,
): Promise<GetSystemResponse> {
  const [site, jobs] = await Promise.all([
    SystemStatus.getSiteVersion(),
    SystemStatus.getJobs(req.ctx.configuration),
  ]);
  const startedAt = Math.round(Date.now() - process.uptime() * 1000);
  return new MonkeyResponse("System status retrieved", {
    api: { version, startedAt },
    site,
    jobs,
  });
}

const SHOWN_DEPLOYS = 20;

export async function getDeploys(
  _req: MonkeyRequest,
): Promise<GetDeploysResponse> {
  if (!Deploys.isSetUp()) return new MonkeyResponse("Not set up", null);

  const deploys = await Deploys.getDeploys();
  const previews = await Promise.all(
    DeployTargetSchema.options.map(async (target) => {
      const [live, latest] = await Promise.all([
        Deploys.getLiveCommit(target, deploys),
        Deploys.getLatestCommit(target),
      ]);
      const changes = await Deploys.getNewCommits(target, live, latest.hash);
      return { target, live, latest, changes };
    }),
  );
  return new MonkeyResponse("Deploys retrieved", {
    deploys: deploys.slice(0, SHOWN_DEPLOYS),
    previews,
  });
}

const describeDeploy = ({ target, commit }: DeployOptionsRequest): string =>
  `deploy ${target} ${commit}`;

export async function getDeployOptions(
  req: MonkeyRequest<undefined, DeployOptionsRequest>,
): Promise<PasskeyOptionsResponse> {
  return await startConfirmation(req, describeDeploy(req.body));
}

export async function deploy(
  req: MonkeyRequest<undefined, DeployRequest>,
  recordChanges: RecordChanges,
): Promise<MonkeyResponse> {
  const { target, commit } = req.body;
  await assertConfirmed(req, describeDeploy(req.body), req.body);
  await Deploys.startDeploy(target, commit);
  recordChanges([{ field: "commit", to: commit }]);
  return new MonkeyResponse(`Deploying the ${target}`, null);
}

export async function getTools(_req: MonkeyRequest): Promise<GetToolsResponse> {
  return new MonkeyResponse("Links retrieved", await AdminToolsDal.getAll());
}

export async function addTool(
  req: MonkeyRequest<undefined, AddToolRequest>,
  recordChanges: RecordChanges,
): Promise<MonkeyResponse> {
  const { name, url } = req.body;
  await AdminToolsDal.add({ name, url });
  recordChanges([{ field: name, to: url }]);
  return new MonkeyResponse("Link added", null);
}

export async function deleteTool(
  req: MonkeyRequest<undefined, undefined, AdminIdParams>,
  recordChanges: RecordChanges,
): Promise<MonkeyResponse> {
  const { name, url } = await AdminToolsDal.remove(req.params.id);
  recordChanges([{ field: name, from: url }]);
  return new MonkeyResponse("Link deleted", null);
}

export async function getErrors(
  req: MonkeyRequest<AdminPageQuery>,
): Promise<GetErrorsResponse> {
  const errors = await ErrorsDal.getPage(req.query.offset);
  return new MonkeyResponse(
    "Errors retrieved",
    errors.map((it) => ({
      _id: it._id,
      timestamp: it.timestamp,
      status: it.status,
      uid: it.uid,
      message: hidePrivateData(req.ctx, it.message),
      stack: hidePrivateData(req.ctx, it.stack),
      endpoint: hidePrivateData(req.ctx, it.endpoint),
      method: it.method,
    })),
  );
}

export async function updateConfiguration(
  req: MonkeyRequest<undefined, PatchConfigurationRequest>,
): Promise<MonkeyResponse> {
  await applyConfiguration(req.body.configuration, req.ctx);
  return new MonkeyResponse("Configuration updated", null);
}

export async function getAuditLog(
  req: MonkeyRequest<AdminPageQuery>,
): Promise<GetAuditLogResponse> {
  const entries = await AdminAuditDal.getPage(req.query.offset);
  const names = await UserDal.getNames(
    entries.flatMap((it) => it.target.slice(0, 1)),
  );
  return new MonkeyResponse(
    "Audit log retrieved",
    entries.map((it) => ({
      ...replaceObjectId(it),
      targetName: names.get(it.target[0] ?? ""),
    })),
  );
}
