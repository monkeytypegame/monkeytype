import { MonkeyResponse } from "../../utils/monkey-response";
import { buildMonkeyMail } from "../../utils/monkey-mail";
import * as UserDAL from "../../dal/user";
import * as ReportDAL from "../../dal/report";
import * as EventLogsDal from "../../dal/event-logs";
import * as ResultDAL from "../../dal/result";
import { isCompressedEventLog } from "@monkeytype/event-log/compress";
import GeorgeQueue from "../../queues/george-queue";
import { sendForgotPasswordEmail as authSendForgotPasswordEmail } from "../../utils/auth";
import {
  AcceptReportsRequest,
  ClearStreakHourOffsetRequest,
  DeleteUserRequest,
  GetSavedEventLogQuery,
  GetSavedEventLogResponse,
  GetTribeAdminTicketResponse,
  RejectReportsRequest,
  SendForgotPasswordEmailRequest,
  ToggleBanRequest,
  ToggleBanResponse,
} from "@monkeytype/contracts/admin";
import MonkeyError, { getErrorMessage } from "../../utils/error";
import { Configuration } from "@monkeytype/schemas/configuration";
import { addImportantLog } from "../../dal/logs";
import { MonkeyRequest } from "../types";
import { purgeUserFromDailyLeaderboards } from "../../utils/daily-leaderboards";
import { purgeUserFromXpLeaderboards } from "../../services/weekly-xp-leaderboard";
import { deleteUserAccount } from "../../services/user-deletion";
import { signTribeAdminTicket } from "../../utils/tribe-ticket";

export async function test(_req: MonkeyRequest): Promise<MonkeyResponse> {
  return new MonkeyResponse("OK", null);
}

export async function toggleBan(
  req: MonkeyRequest<undefined, ToggleBanRequest>,
): Promise<ToggleBanResponse> {
  const { uid } = req.body;

  const user = await UserDAL.getPartialUser(uid, "toggle ban", [
    "banned",
    "discordId",
  ]);
  const discordId = user.discordId;
  const discordIdIsValid = discordId !== undefined && discordId !== "";

  const banning = !user.banned;

  await UserDAL.setBanned(uid, banning);
  if (discordIdIsValid) await GeorgeQueue.userBanned(discordId, banning);

  if (banning) {
    await Promise.all([
      purgeUserFromDailyLeaderboards(
        uid,
        req.ctx.configuration.dailyLeaderboards,
      ),
      purgeUserFromXpLeaderboards(
        uid,
        req.ctx.configuration.leaderboards.weeklyXp,
      ),
    ]);
  }

  void addImportantLog("user_ban_toggled", { banned: banning }, uid);

  return new MonkeyResponse(`Ban toggled`, {
    banned: banning,
  });
}

export async function clearStreakHourOffset(
  req: MonkeyRequest<undefined, ClearStreakHourOffsetRequest>,
): Promise<MonkeyResponse> {
  const { uid } = req.body;

  await UserDAL.clearStreakHourOffset(uid);
  void addImportantLog("admin_streak_hour_offset_cleared_by", {}, uid);

  return new MonkeyResponse("Streak hour offset cleared", null);
}

export async function deleteUser(
  req: MonkeyRequest<undefined, DeleteUserRequest>,
): Promise<MonkeyResponse> {
  const { uid } = req.body;

  if (uid === req.ctx.decodedToken.uid) {
    throw new MonkeyError(
      403,
      "You cannot delete your own account with this endpoint",
    );
  }

  const userInfo = await deleteUserAccount(uid, req.ctx.configuration);

  void addImportantLog(
    "user_deleted_by_admin",
    `${userInfo?.email} ${userInfo?.name}`,
    uid,
  );

  return new MonkeyResponse("User deleted", null);
}

export async function acceptReports(
  req: MonkeyRequest<undefined, AcceptReportsRequest>,
): Promise<MonkeyResponse> {
  await handleReports(
    req.body.reports.map((it) => ({ ...it })),
    true,
    req.ctx.configuration.users.inbox,
  );
  return new MonkeyResponse("Reports removed and users notified.", null);
}

export async function rejectReports(
  req: MonkeyRequest<undefined, RejectReportsRequest>,
): Promise<MonkeyResponse> {
  await handleReports(
    req.body.reports.map((it) => ({ ...it })),
    false,
    req.ctx.configuration.users.inbox,
  );
  return new MonkeyResponse("Reports removed and users notified.", null);
}

export async function handleReports(
  reports: { reportId: string; reason?: string }[],
  accept: boolean,
  inboxConfig: Configuration["users"]["inbox"],
): Promise<void> {
  const reportIds = reports.map(({ reportId }) => reportId);

  const reportsFromDb = await ReportDAL.getReports(reportIds);
  const reportById = new Map(reportsFromDb.map((it) => [it.id, it]));

  const existingReportIds = new Set(reportsFromDb.map((report) => report.id));
  const missingReportIds = reportIds.filter(
    (reportId) => !existingReportIds.has(reportId),
  );

  if (missingReportIds.length > 0) {
    throw new MonkeyError(
      404,
      `Reports not found for some IDs ${missingReportIds.join(",")}`,
    );
  }

  await ReportDAL.deleteReports(reportIds);

  for (const { reportId, reason } of reports) {
    try {
      const report = reportById.get(reportId);
      if (!report) {
        throw new MonkeyError(404, `Report not found for ID: ${reportId}`);
      }

      let mailBody = "";
      if (accept) {
        mailBody = `Your report regarding ${report.type} ${
          report.contentId
        } (${report.reason.toLowerCase()}) has been approved. Thank you.`;
      } else {
        mailBody = `Sorry, but your report regarding ${report.type} ${
          report.contentId
        } (${report.reason.toLowerCase()}) has been denied. ${
          reason !== undefined ? `\nReason: ${reason}` : ""
        }`;
      }

      const mailSubject = accept ? "Report approved" : "Report denied";
      const mail = buildMonkeyMail({
        subject: mailSubject,
        body: mailBody,
      });
      await UserDAL.addToInbox(report.uid, [mail], inboxConfig);
    } catch (e) {
      if (e instanceof MonkeyError) {
        throw new MonkeyError(e.status, e.message);
      } else {
        throw new MonkeyError(
          500,
          `Error handling reports: ${getErrorMessage(e)}`,
        );
      }
    }
  }
}

export async function sendForgotPasswordEmail(
  req: MonkeyRequest<undefined, SendForgotPasswordEmailRequest>,
): Promise<MonkeyResponse> {
  const { email } = req.body;
  await authSendForgotPasswordEmail(email);
  return new MonkeyResponse("Password reset request email sent.", null);
}

export async function getSavedEventLog(
  req: MonkeyRequest<GetSavedEventLogQuery>,
): Promise<GetSavedEventLogResponse> {
  const { uid, slot } = req.query;

  const saved = await EventLogsDal.get(uid, slot);
  if (saved === null) {
    throw new MonkeyError(404, "No saved event log");
  }

  const compressed = Buffer.from(saved.eventLog.buffer).toString("base64");
  // only a log stored before the marker existed lacks it
  if (!isCompressedEventLog(compressed)) {
    throw new MonkeyError(500, "Saved event log has no marker", undefined, uid);
  }
  // the metadata is the result's: the log only keeps its id. Results are
  // only deleted with all of a user's saved logs, so it exists.
  const result = await ResultDAL.getResult(uid, saved.resultId);
  return new MonkeyResponse("Saved event log retrieved", {
    uid,
    slot: saved.slot,
    resultId: saved.resultId,
    wpm: result.wpm,
    acc: result.acc,
    timestamp: result.timestamp,
    // stored results omit default values
    language: result.language ?? "english",
    punctuation: result.punctuation ?? false,
    numbers: result.numbers ?? false,
    eventLog: compressed,
  });
}

export async function getTribeTicket(
  req: MonkeyRequest,
): Promise<GetTribeAdminTicketResponse> {
  const { uid } = req.ctx.decodedToken;
  const { name } = await UserDAL.getPartialUser(uid, "get tribe admin ticket", [
    "name",
  ]);

  const ticket = await signTribeAdminTicket(uid, name);
  if (ticket === undefined) {
    throw new MonkeyError(503, "Tribe tickets are not configured");
  }
  return new MonkeyResponse("Tribe admin ticket generated", { ticket });
}
