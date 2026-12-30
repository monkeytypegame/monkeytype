import { describe, it, expect, beforeEach, vi } from "vitest";
import { setup } from "../../__testData__/controller-test";
import { Binary, ObjectId } from "mongodb";
import * as EventLogsDal from "../../../src/dal/event-logs";
import * as ResultDal from "../../../src/dal/result";
import { DBResult } from "../../../src/utils/result";
import * as Configuration from "../../../src/init/configuration";
import * as AdminUuidDal from "../../../src/dal/admin-uids";
import * as UserDal from "../../../src/dal/user";
import * as ReportDal from "../../../src/dal/report";
import * as LogsDal from "../../../src/dal/logs";
import GeorgeQueue from "../../../src/queues/george-queue";
import * as AuthUtil from "../../../src/utils/auth";
import * as DailyLeaderboards from "../../../src/utils/daily-leaderboards";
import * as WeeklyXpLeaderboard from "../../../src/services/weekly-xp-leaderboard";
import * as UserDeletion from "../../../src/services/user-deletion";

import { enableRateLimitExpects } from "../../__testData__/rate-limit";
import Test from "supertest/lib/test";

const { mockApp, uid } = setup();
const configuration = Configuration.getCachedConfiguration();
enableRateLimitExpects();

describe("AdminController", () => {
  const isAdminMock = vi.spyOn(AdminUuidDal, "isAdmin");
  const logsAddImportantLog = vi.spyOn(LogsDal, "addImportantLog");

  beforeEach(async () => {
    isAdminMock.mockClear();
    await enableAdminEndpoints(true);
    isAdminMock.mockResolvedValue(true);
    logsAddImportantLog.mockClear().mockResolvedValue();
  });

  describe("check for admin", () => {
    it("should succeed if user is admin", async () => {
      //GIVEN

      //WHEN
      const { body } = await mockApp
        .get("/admin")
        .set("Authorization", `Bearer ${uid}`)
        .expect(200);

      //THEN
      expect(body).toEqual({
        message: "OK",
        data: null,
      });

      expect(isAdminMock).toHaveBeenCalledWith(uid);
    });
    it("should fail if user is no admin", async () => {
      await expectFailForNonAdmin(
        mockApp.get("/admin").set("Authorization", `Bearer ${uid}`),
      );
    });
    it("should fail if admin endpoints are disabled", async () => {
      await expectFailForDisabledEndpoint(
        mockApp.get("/admin").set("Authorization", `Bearer ${uid}`),
      );
    });
    it("should be rate limited", async () => {
      await expect(
        mockApp.get("/admin").set("Authorization", `Bearer ${uid}`),
      ).toBeRateLimited({ max: 1, windowMs: 5000 });
    });
  });

  describe("toggle ban", () => {
    const userBannedMock = vi.spyOn(UserDal, "setBanned");
    const georgeBannedMock = vi.spyOn(GeorgeQueue, "userBanned");
    const getUserMock = vi.spyOn(UserDal, "getPartialUser");
    const purgeUserFromDailyLeaderboardsMock = vi.spyOn(
      DailyLeaderboards,
      "purgeUserFromDailyLeaderboards",
    );
    const purgeUserFromXpLeaderboardsMock = vi.spyOn(
      WeeklyXpLeaderboard,
      "purgeUserFromXpLeaderboards",
    );

    beforeEach(() => {
      [
        userBannedMock,
        georgeBannedMock,
        getUserMock,
        purgeUserFromDailyLeaderboardsMock,
        purgeUserFromXpLeaderboardsMock,
      ].forEach((it) => it.mockClear());
      userBannedMock.mockResolvedValue();
      purgeUserFromDailyLeaderboardsMock.mockResolvedValue();
      purgeUserFromXpLeaderboardsMock.mockResolvedValue();
    });

    it("should ban user with discordId", async () => {
      //GIVEN
      const victimUid = new ObjectId().toHexString();
      getUserMock.mockResolvedValue({
        banned: false,
        discordId: "discordId",
      } as any);

      //WHEN
      const { body } = await mockApp
        .post("/admin/toggleBan")
        .send({ uid: victimUid })
        .set("Authorization", `Bearer ${uid}`)
        .expect(200);

      //THEN
      expect(body).toEqual({
        message: "Ban toggled",
        data: { banned: true },
      });

      expect(getUserMock).toHaveBeenCalledWith(victimUid, "toggle ban", [
        "banned",
        "discordId",
      ]);
      expect(userBannedMock).toHaveBeenCalledWith(victimUid, true);
      expect(georgeBannedMock).toHaveBeenCalledWith("discordId", true);
      expect(purgeUserFromDailyLeaderboardsMock).toHaveBeenCalledWith(
        victimUid,
        (await configuration).dailyLeaderboards,
      );
      expect(purgeUserFromXpLeaderboardsMock).toHaveBeenCalledWith(
        victimUid,
        (await configuration).leaderboards.weeklyXp,
      );
    });
    it("should unban user without discordId", async () => {
      //GIVEN
      const victimUid = new ObjectId().toHexString();
      getUserMock.mockResolvedValue({
        banned: true,
      } as any);

      //WHEN
      const { body } = await mockApp
        .post("/admin/toggleBan")
        .send({ uid: victimUid })
        .set("Authorization", `Bearer ${uid}`)
        .expect(200);

      //THEN
      expect(body).toEqual({
        message: "Ban toggled",
        data: { banned: false },
      });

      expect(getUserMock).toHaveBeenCalledWith(victimUid, "toggle ban", [
        "banned",
        "discordId",
      ]);
      expect(userBannedMock).toHaveBeenCalledWith(victimUid, false);
      expect(georgeBannedMock).not.toHaveBeenCalled();
      expect(purgeUserFromDailyLeaderboardsMock).not.toHaveBeenCalled();
      expect(purgeUserFromXpLeaderboardsMock).not.toHaveBeenCalled();
    });
    it("should fail without mandatory properties", async () => {
      //GIVEN

      //WHEN
      const { body } = await mockApp
        .post("/admin/toggleBan")
        .send({})
        .set("Authorization", `Bearer ${uid}`)
        .expect(422);

      //THEN
      expect(body).toEqual({
        message: "Invalid request data schema",
        validationErrors: ['"uid" Required'],
      });
    });
    it("should fail with unknown properties", async () => {
      //GIVEN

      //WHEN
      const { body } = await mockApp
        .post("/admin/toggleBan")
        .send({ uid: new ObjectId().toHexString(), extra: "value" })
        .set("Authorization", `Bearer ${uid}`)
        .expect(422);

      //THEN
      expect(body).toEqual({
        message: "Invalid request data schema",
        validationErrors: ["Unrecognized key(s) in object: 'extra'"],
      });
    });
    it("should fail if user is no admin", async () => {
      await expectFailForNonAdmin(
        mockApp
          .post("/admin/toggleBan")
          .send({ uid: new ObjectId().toHexString() })
          .set("Authorization", `Bearer ${uid}`),
      );
    });
    it("should fail if admin endpoints are disabled", async () => {
      //GIVEN
      await expectFailForDisabledEndpoint(
        mockApp
          .post("/admin/toggleBan")
          .send({ uid: new ObjectId().toHexString() })
          .set("Authorization", `Bearer ${uid}`),
      );
    });
    it("should be rate limited", async () => {
      //GIVEN
      const victimUid = new ObjectId().toHexString();
      getUserMock.mockResolvedValue({
        banned: false,
        discordId: "discordId",
      } as any);

      //WHEN
      await expect(
        mockApp
          .post("/admin/toggleBan")
          .send({ uid: victimUid })
          .set("Authorization", `Bearer ${uid}`),
      ).toBeRateLimited({ max: 1, windowMs: 5000 });
    });
  });

  describe("clear streak hour offset", () => {
    const clearStreakHourOffset = vi.spyOn(UserDal, "clearStreakHourOffset");

    beforeEach(() => {
      clearStreakHourOffset.mockClear();
      clearStreakHourOffset.mockResolvedValue();
    });

    it("should clear streak hour offset for user", async () => {
      //GIVEN
      const victimUid = new ObjectId().toHexString();

      //WHEN
      const { body } = await mockApp
        .post("/admin/clearStreakHourOffset")
        .send({ uid: victimUid })
        .set("Authorization", `Bearer ${uid}`)
        .expect(200);

      //THEN
      expect(body).toEqual({
        message: "Streak hour offset cleared",
        data: null,
      });
      expect(clearStreakHourOffset).toHaveBeenCalledWith(victimUid);
    });
    it("should fail without mandatory properties", async () => {
      //GIVEN

      //WHEN
      const { body } = await mockApp
        .post("/admin/clearStreakHourOffset")
        .send({})
        .set("Authorization", `Bearer ${uid}`)
        .expect(422);

      //THEN
      expect(body).toEqual({
        message: "Invalid request data schema",
        validationErrors: ['"uid" Required'],
      });
    });
    it("should fail with unknown properties", async () => {
      //GIVEN

      //WHEN
      const { body } = await mockApp
        .post("/admin/clearStreakHourOffset")
        .send({ uid: new ObjectId().toHexString(), extra: "value" })
        .set("Authorization", `Bearer ${uid}`)
        .expect(422);

      //THEN
      expect(body).toEqual({
        message: "Invalid request data schema",
        validationErrors: ["Unrecognized key(s) in object: 'extra'"],
      });
    });
    it("should fail if user is no admin", async () => {
      await expectFailForNonAdmin(
        mockApp
          .post("/admin/clearStreakHourOffset")
          .send({ uid: new ObjectId().toHexString() })
          .set("Authorization", `Bearer ${uid}`),
      );
    });
    it("should fail if admin endpoints are disabled", async () => {
      //GIVEN
      await expectFailForDisabledEndpoint(
        mockApp
          .post("/admin/clearStreakHourOffset")
          .send({ uid: new ObjectId().toHexString() })
          .set("Authorization", `Bearer ${uid}`),
      );
    });
    it("should be rate limited", async () => {
      //GIVEN
      const victimUid = new ObjectId().toHexString();

      //WHEN
      await expect(
        mockApp
          .post("/admin/clearStreakHourOffset")
          .send({ uid: victimUid })
          .set("Authorization", `Bearer ${uid}`),
      ).toBeRateLimited({ max: 1, windowMs: 5000 });
    });
  });

  describe("accept reports", () => {
    const getReportsMock = vi.spyOn(ReportDal, "getReports");
    const deleteReportsMock = vi.spyOn(ReportDal, "deleteReports");
    const addToInboxMock = vi.spyOn(UserDal, "addToInbox");

    beforeEach(() => {
      [getReportsMock, deleteReportsMock, addToInboxMock].forEach((it) =>
        it.mockClear(),
      );
      deleteReportsMock.mockResolvedValue();
    });

    it("should accept reports", async () => {
      //GIVEN
      const reportOne = {
        id: "1",
        reason: "one",
      } as any as ReportDal.DBReport;
      const reportTwo = {
        id: "2",
        reason: "two",
      } as any as ReportDal.DBReport;
      getReportsMock.mockResolvedValue([reportOne, reportTwo]);

      //WHEN
      const { body } = await mockApp
        .post("/admin/report/accept")
        .send({
          reports: [{ reportId: reportOne.id }, { reportId: reportTwo.id }],
        })
        .set("Authorization", `Bearer ${uid}`)
        .expect(200);

      expect(body).toEqual({
        message: "Reports removed and users notified.",
        data: null,
      });

      expect(addToInboxMock).toHaveBeenCalledTimes(2);
      expect(deleteReportsMock).toHaveBeenCalledWith(["1", "2"]);
    });
    it("should fail wihtout mandatory properties", async () => {
      //WHEN
      const { body } = await mockApp
        .post("/admin/report/accept")
        .send({})
        .set("Authorization", `Bearer ${uid}`)
        .expect(422);

      expect(body).toEqual({
        message: "Invalid request data schema",
        validationErrors: ['"reports" Required'],
      });
    });
    it("should fail with empty reports", async () => {
      //WHEN
      const { body } = await mockApp
        .post("/admin/report/accept")
        .send({ reports: [] })
        .set("Authorization", `Bearer ${uid}`)
        .expect(422);

      expect(body).toEqual({
        message: "Invalid request data schema",
        validationErrors: [
          '"reports" Array must contain at least 1 element(s)',
        ],
      });
    });
    it("should fail with unknown properties", async () => {
      //WHEN
      const { body } = await mockApp
        .post("/admin/report/accept")
        .send({ reports: [{ reportId: "1", extra2: "value" }], extra: "value" })
        .set("Authorization", `Bearer ${uid}`)
        .expect(422);

      expect(body).toEqual({
        message: "Invalid request data schema",
        validationErrors: [
          `"reports.0" Unrecognized key(s) in object: 'extra2'`,
          "Unrecognized key(s) in object: 'extra'",
        ],
      });
    });
    it("should fail if user is no admin", async () => {
      await expectFailForNonAdmin(
        mockApp
          .post("/admin/report/accept")
          .send({ reports: [] })
          .set("Authorization", `Bearer ${uid}`),
      );
    });
    it("should fail if admin endpoints are disabled", async () => {
      //GIVEN
      await expectFailForDisabledEndpoint(
        mockApp
          .post("/admin/report/accept")
          .send({ reports: [] })
          .set("Authorization", `Bearer ${uid}`),
      );
    });
    it("should be rate limited", async () => {
      //GIVEN
      getReportsMock.mockResolvedValue([{ id: "1", reason: "one" } as any]);

      //WHEN
      await expect(
        mockApp
          .post("/admin/report/accept")
          .send({ reports: [{ reportId: "1" }] })
          .set("Authorization", `Bearer ${uid}`),
      ).toBeRateLimited({ max: 1, windowMs: 5000 });
    });
  });
  describe("reject reports", () => {
    const getReportsMock = vi.spyOn(ReportDal, "getReports");
    const deleteReportsMock = vi.spyOn(ReportDal, "deleteReports");
    const addToInboxMock = vi.spyOn(UserDal, "addToInbox");

    beforeEach(() => {
      [getReportsMock, deleteReportsMock, addToInboxMock].forEach((it) => {
        it.mockClear();
        deleteReportsMock.mockResolvedValue();
      });
    });

    it("should reject reports", async () => {
      //GIVEN
      const reportOne = {
        id: "1",
        reason: "one",
      } as any as ReportDal.DBReport;
      const reportTwo = {
        id: "2",
        reason: "two",
      } as any as ReportDal.DBReport;
      getReportsMock.mockResolvedValue([reportOne, reportTwo]);

      //WHEN
      const { body } = await mockApp
        .post("/admin/report/reject")
        .send({
          reports: [
            { reportId: reportOne.id, reason: "test" },
            { reportId: reportTwo.id },
          ],
        })
        .set("Authorization", `Bearer ${uid}`)
        .expect(200);

      expect(body).toEqual({
        message: "Reports removed and users notified.",
        data: null,
      });

      expect(addToInboxMock).toHaveBeenCalledTimes(2);
      expect(deleteReportsMock).toHaveBeenCalledWith(["1", "2"]);
    });
    it("should fail wihtout mandatory properties", async () => {
      //WHEN
      const { body } = await mockApp
        .post("/admin/report/reject")
        .send({})
        .set("Authorization", `Bearer ${uid}`)
        .expect(422);

      expect(body).toEqual({
        message: "Invalid request data schema",
        validationErrors: ['"reports" Required'],
      });
    });
    it("should fail with empty reports", async () => {
      //WHEN
      const { body } = await mockApp
        .post("/admin/report/reject")
        .send({ reports: [] })
        .set("Authorization", `Bearer ${uid}`)
        .expect(422);

      expect(body).toEqual({
        message: "Invalid request data schema",
        validationErrors: [
          '"reports" Array must contain at least 1 element(s)',
        ],
      });
    });
    it("should fail with unknown properties", async () => {
      //WHEN
      const { body } = await mockApp
        .post("/admin/report/reject")
        .send({ reports: [{ reportId: "1", extra2: "value" }], extra: "value" })
        .set("Authorization", `Bearer ${uid}`)
        .expect(422);

      expect(body).toEqual({
        message: "Invalid request data schema",
        validationErrors: [
          `"reports.0" Unrecognized key(s) in object: 'extra2'`,
          "Unrecognized key(s) in object: 'extra'",
        ],
      });
    });
    it("should fail if user is no admin", async () => {
      await expectFailForNonAdmin(
        mockApp
          .post("/admin/report/reject")
          .send({ reports: [] })
          .set("Authorization", `Bearer ${uid}`),
      );
    });
    it("should fail if admin endpoints are disabled", async () => {
      //GIVEN
      await expectFailForDisabledEndpoint(
        mockApp
          .post("/admin/report/reject")
          .send({ reports: [] })
          .set("Authorization", `Bearer ${uid}`),
      );
    });
    it("should be rate limited", async () => {
      //GIVEN
      getReportsMock.mockResolvedValue([{ id: "1", reason: "one" } as any]);

      //WHEN
      await expect(
        mockApp
          .post("/admin/report/reject")
          .send({ reports: [{ reportId: "1" }] })
          .set("Authorization", `Bearer ${uid}`),
      ).toBeRateLimited({ max: 1, windowMs: 5000 });
    });
  });
  describe("delete user", () => {
    const deleteUserAccountMock = vi.spyOn(UserDeletion, "deleteUserAccount");

    beforeEach(() => {
      deleteUserAccountMock.mockClear().mockResolvedValue(undefined);
    });

    it("should delete user", async () => {
      //GIVEN
      const victimUid = new ObjectId().toHexString();
      deleteUserAccountMock.mockResolvedValue({
        banned: false,
        name: "victim",
        email: "victim@example.com",
      });

      //WHEN
      const { body } = await mockApp
        .post("/admin/deleteUser")
        .send({ uid: victimUid })
        .set("Authorization", `Bearer ${uid}`)
        .expect(200);

      //THEN
      expect(body).toEqual({
        message: "User deleted",
        data: null,
      });

      expect(deleteUserAccountMock).toHaveBeenCalledWith(
        victimUid,
        expect.anything(),
      );
      expect(logsAddImportantLog).toHaveBeenCalledWith(
        "user_deleted_by_admin",
        "victim@example.com victim",
        victimUid,
      );
    });
    it("should fail for own account", async () => {
      //WHEN
      const { body } = await mockApp
        .post("/admin/deleteUser")
        .send({ uid })
        .set("Authorization", `Bearer ${uid}`)
        .expect(403);

      //THEN
      expect(body.message).toEqual(
        "You cannot delete your own account with this endpoint",
      );
      expect(deleteUserAccountMock).not.toHaveBeenCalled();
    });
    it("should fail with unknown properties", async () => {
      //WHEN
      const { body } = await mockApp
        .post("/admin/deleteUser")
        .send({ uid: new ObjectId().toHexString(), extra: "value" })
        .set("Authorization", `Bearer ${uid}`)
        .expect(422);

      //THEN
      expect(body).toEqual({
        message: "Invalid request data schema",
        validationErrors: [`Unrecognized key(s) in object: 'extra'`],
      });
    });
    it("should fail for non admin", async () => {
      await expectFailForNonAdmin(
        mockApp
          .post("/admin/deleteUser")
          .send({ uid: new ObjectId().toHexString() })
          .set("Authorization", `Bearer ${uid}`),
      );
    });
    it("should fail if admin endpoints are disabled", async () => {
      await expectFailForDisabledEndpoint(
        mockApp
          .post("/admin/deleteUser")
          .send({ uid: new ObjectId().toHexString() })
          .set("Authorization", `Bearer ${uid}`),
      );
    });
    it("should be rate limited", async () => {
      await expect(
        mockApp
          .post("/admin/deleteUser")
          .send({ uid: new ObjectId().toHexString() })
          .set("Authorization", `Bearer ${uid}`),
      ).toBeRateLimited({ max: 1, windowMs: 5000 });
    });
  });

  describe("send forgot password email", () => {
    const sendForgotPasswordEmailMock = vi.spyOn(
      AuthUtil,
      "sendForgotPasswordEmail",
    );

    beforeEach(() => {
      sendForgotPasswordEmailMock.mockClear();
    });

    it("should send forgot password link", async () => {
      //GIVEN

      //WHEN
      const { body } = await mockApp
        .post("/admin/sendForgotPasswordEmail")
        .send({ email: "meowdec@example.com" })
        .set("Authorization", `Bearer ${uid}`)
        .expect(200);

      //THEN
      expect(body).toEqual({
        message: "Password reset request email sent.",
        data: null,
      });

      expect(sendForgotPasswordEmailMock).toHaveBeenCalledWith(
        "meowdec@example.com",
      );
    });
    it("should be rate limited", async () => {
      //WHEN
      await expect(
        mockApp
          .post("/admin/sendForgotPasswordEmail")
          .send({ email: "meowdec@example.com" })
          .set("Authorization", `Bearer ${uid}`),
      ).toBeRateLimited({ max: 1, windowMs: 5000 });
    });
  });

  describe("audit log", () => {
    const target = new ObjectId().toHexString();

    it.each([
      ["toggleBan", "/toggleBan", { uid: target }, target],
      [
        "clearStreakHourOffset",
        "/clearStreakHourOffset",
        { uid: target },
        target,
      ],
      ["deleteUser", "/deleteUser", { uid: target }, target],
      [
        "acceptReports",
        "/report/accept",
        { reports: [{ reportId: "1" }, { reportId: "2" }] },
        ["1", "2"],
      ],
      [
        "rejectReports",
        "/report/reject",
        { reports: [{ reportId: "1" }] },
        ["1"],
      ],
      [
        "sendForgotPasswordEmail",
        "/sendForgotPasswordEmail",
        { email: "bob@example.com" },
        "bob@example.com",
      ],
    ])(
      "should log %s, also if it fails",
      async (action, path, body, target) => {
        //GIVEN
        const fail = new Error("failed on purpose");
        vi.spyOn(UserDal, "getPartialUser").mockRejectedValueOnce(fail);
        vi.spyOn(UserDal, "clearStreakHourOffset").mockRejectedValueOnce(fail);
        vi.spyOn(UserDeletion, "deleteUserAccount").mockRejectedValueOnce(fail);
        vi.spyOn(ReportDal, "getReports").mockRejectedValueOnce(fail);
        vi.spyOn(AuthUtil, "sendForgotPasswordEmail").mockRejectedValueOnce(
          fail,
        );

        //WHEN
        await mockApp
          .post(`/admin${path}`)
          .send(body)
          .set("Authorization", `Bearer ${uid}`)
          .expect(500);

        //THEN
        expect(logsAddImportantLog).toHaveBeenCalledExactlyOnceWith(
          "admin_action",
          { action, success: false, target },
          uid,
        );
      },
    );

    it("should log the admin and the user if it worked", async () => {
      vi.spyOn(UserDal, "clearStreakHourOffset")
        .mockReset()
        .mockResolvedValue();

      await mockApp
        .post("/admin/clearStreakHourOffset")
        .send({ uid: target })
        .set("Authorization", `Bearer ${uid}`)
        .expect(200);

      expect(logsAddImportantLog).toHaveBeenCalledWith(
        "admin_action",
        { action: "clearStreakHourOffset", success: true, target },
        uid,
      );
    });

    it("should log opening a saved event log", async () => {
      vi.spyOn(EventLogsDal, "get").mockResolvedValueOnce(null);

      await mockApp
        .get("/admin/eventLogs")
        .query({ uid: target })
        .set("Authorization", `Bearer ${uid}`)
        .expect(404);

      expect(logsAddImportantLog).toHaveBeenCalledExactlyOnceWith(
        "admin_action",
        { action: "getSavedEventLog", success: false, target },
        uid,
      );
    });

    it("should not log refused requests", async () => {
      isAdminMock.mockResolvedValue(false);

      await mockApp
        .post("/admin/deleteUser")
        .send({ uid: target })
        .set("Authorization", `Bearer ${uid}`)
        .expect(403);

      expect(logsAddImportantLog).not.toHaveBeenCalled();
    });
  });

  describe("get saved event log", () => {
    const getMock = vi.spyOn(EventLogsDal, "get");
    // the MTEVENTLOG// marker bytes, then gzip bytes
    const stored = Buffer.from([
      ...[0x31, 0x31, 0x15, 0x10, 0xd4, 0xcb, 0x38, 0x6f, 0xff],
      0x1f,
      0x8b,
      1,
      2,
      3,
    ]);
    const getResultMock = vi.spyOn(ResultDal, "getResult");
    const saved = {
      _id: new ObjectId(),
      uid: "someUid",
      slot: "time60",
      wpm: 150,
      resultId: new ObjectId().toHexString(),
      eventLog: new Binary(stored),
    };
    // stored results omit default values: english, no punctuation
    const result = {
      wpm: 150,
      acc: 98,
      timestamp: 1000,
      numbers: true,
    } as DBResult;

    beforeEach(() => {
      getMock.mockClear().mockResolvedValue(saved);
      getResultMock.mockClear().mockResolvedValue(result);
    });

    it("should return the compressed log with its metadata", async () => {
      //WHEN
      const { body } = await mockApp
        .get("/admin/eventLogs?uid=someUid")
        .set("Authorization", `Bearer ${uid}`)
        .expect(200);

      //THEN
      expect(body).toEqual({
        message: "Saved event log retrieved",
        data: {
          uid: "someUid",
          slot: "time60",
          wpm: 150,
          acc: 98,
          timestamp: 1000,
          resultId: saved.resultId,
          language: "english",
          punctuation: false,
          numbers: true,
          eventLog: `MTEVENTLOG//H4sBAgM=`,
        },
      });
      expect(getMock).toHaveBeenCalledWith("someUid", "time60");
      expect(getResultMock).toHaveBeenCalledWith("someUid", saved.resultId);
    });
    it("should fail when the user has none", async () => {
      //GIVEN
      getMock.mockResolvedValue(null);

      //WHEN
      const { body } = await mockApp
        .get("/admin/eventLogs?uid=someUid")
        .set("Authorization", `Bearer ${uid}`)
        .expect(404);

      //THEN
      expect(body.message).toEqual("No saved event log");
    });
    it("should fail on a stored log without the marker", async () => {
      //GIVEN
      getMock.mockResolvedValue({
        ...saved,
        eventLog: new Binary(Buffer.from([0x1f, 0x8b, 1, 2, 3])),
      });

      //WHEN
      const { body } = await mockApp
        .get("/admin/eventLogs?uid=someUid")
        .set("Authorization", `Bearer ${uid}`)
        .expect(500);

      //THEN
      expect(body.message).toMatch(/^Saved event log has no marker/);
    });
    it("should get the requested slot", async () => {
      //WHEN
      await mockApp
        .get("/admin/eventLogs?uid=someUid&slot=englishtime60")
        .set("Authorization", `Bearer ${uid}`)
        .expect(200);

      //THEN
      expect(getMock).toHaveBeenCalledWith("someUid", "englishtime60");
    });
    it("should fail without a uid", async () => {
      await mockApp
        .get("/admin/eventLogs")
        .set("Authorization", `Bearer ${uid}`)
        .expect(422);
    });
    it("should fail for an empty slot", async () => {
      await mockApp
        .get("/admin/eventLogs?uid=someUid&slot=")
        .set("Authorization", `Bearer ${uid}`)
        .expect(422);
    });
    it("should fail if user is no admin", async () => {
      await expectFailForNonAdmin(
        mockApp
          .get("/admin/eventLogs?uid=someUid")
          .set("Authorization", `Bearer ${uid}`),
      );
    });
    it("should fail if admin endpoints are disabled", async () => {
      await expectFailForDisabledEndpoint(
        mockApp
          .get("/admin/eventLogs?uid=someUid")
          .set("Authorization", `Bearer ${uid}`),
      );
    });
  });

  async function expectFailForNonAdmin(call: Test): Promise<void> {
    isAdminMock.mockResolvedValue(false);
    const { body } = await call.expect(403);
    expect(body.message).toEqual("You don't have permission to do this.");
  }
  async function expectFailForDisabledEndpoint(call: Test): Promise<void> {
    await enableAdminEndpoints(false);
    const { body } = await call.expect(503);
    expect(body.message).toEqual("Admin endpoints are currently disabled.");
  }
});
async function enableAdminEndpoints(enabled: boolean): Promise<void> {
  const mockConfig = await configuration;
  mockConfig.admin = { ...mockConfig.admin, endpointsEnabled: enabled };

  vi.spyOn(Configuration, "getCachedConfiguration").mockResolvedValue(
    mockConfig,
  );
}
