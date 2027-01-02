import { adminContract } from "@monkeytype/contracts/admin";
import {
  AdminLevel,
  AdminLevelSchema,
  hasAdminLevel,
} from "@monkeytype/schemas/admin";
import { ObjectId } from "mongodb";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as AdminAccountsDal from "../../../src/dal/admin-accounts";
import * as AdminAuditDal from "../../../src/dal/admin-audit";
import * as ConfigDal from "../../../src/dal/config";
import * as ErrorsDal from "../../../src/dal/errors";
import * as EventLogsDal from "../../../src/dal/event-logs";
import * as LogsDal from "../../../src/dal/logs";
import * as ReportDal from "../../../src/dal/report";
import * as ResultDal from "../../../src/dal/result";
import * as UserDal from "../../../src/dal/user";
import MonkeyError from "../../../src/utils/error";
import * as Deploys from "../../../src/services/deploys";
import * as UserBan from "../../../src/services/user-ban";
import * as UserDeletion from "../../../src/services/user-deletion";
import * as AuthUtils from "../../../src/utils/auth";
import * as Passkeys from "../../../src/utils/passkeys";
import { setup } from "../../__testData__/controller-test";

const { mockApp } = setup();
const uid = new ObjectId().toHexString();
const accountId = new ObjectId();

const routes = Object.entries(adminContract).map(([name, route]) => ({
  name,
  method: route.method.toLowerCase() as "get" | "post" | "put",
  path: route.path
    .replace(":uid", uid)
    .replace(/:(id|resultId)/, accountId.toHexString())
    .replace(":path", "path"),
  metadata: route.metadata,
}));
const SIGN_IN = [
  "getLoginOptions",
  "login",
  "getRegistrationOptions",
  "register",
];

describe("AdminController", () => {
  const getSessionMock = vi.spyOn(AdminAccountsDal, "getSession");
  const auditMock = vi.spyOn(AdminAuditDal, "add");
  const getPartialUserMock = vi.spyOn(UserDal, "getPartialUser");
  const importantLogMock = vi
    .spyOn(LogsDal, "addImportantLog")
    .mockResolvedValue();

  const signIn = (level: AdminLevel): void => {
    getSessionMock.mockResolvedValue({
      accountId: accountId.toHexString(),
      name: "bob",
      level,
    });
  };

  beforeEach(() => {
    getSessionMock.mockReset().mockResolvedValue(null);
    auditMock.mockReset().mockResolvedValue();
    getPartialUserMock.mockReset();
    importantLogMock.mockClear();
  });

  describe("levels", () => {
    it("should be declared by every endpoint except for signing in", () => {
      const withoutLevel = routes.filter(
        (it) => it.metadata.requireAdminLevel === undefined,
      );
      expect(withoutLevel.map((it) => it.name)).toEqual(SIGN_IN);
    });

    it.each(routes.filter((it) => !SIGN_IN.includes(it.name)))(
      "should be enforced for $name",
      async ({ method, path, metadata }) => {
        const required = metadata.requireAdminLevel as AdminLevel;
        // refused before a handler or its validation is reached
        await mockApp[method](path).expect(401);
        await mockApp[method](path)
          .set("Authorization", "Bearer 123456789")
          .expect(401);
        await mockApp[method](path)
          .set("Authorization", "AdminSession unknown")
          .expect(401);

        for (const level of AdminLevelSchema.options) {
          if (hasAdminLevel(level, required)) continue;
          signIn(level);
          await mockApp[method](path)
            .set("Authorization", "AdminSession 123")
            .expect(403);
        }
      },
    );

    it("should not accept a panel session on other endpoints", async () => {
      signIn("owner");
      await mockApp
        .get("/users")
        .set("Authorization", "AdminSession 123")
        .expect(401);
    });
  });

  describe("sign in", () => {
    const takeChallengeMock = vi.spyOn(AdminAccountsDal, "takeChallenge");
    const getByPasskeyMock = vi.spyOn(AdminAccountsDal, "getByPasskey");
    const getByInviteMock = vi.spyOn(AdminAccountsDal, "getByInvite");
    const addPasskeyMock = vi.spyOn(AdminAccountsDal, "addPasskey");
    const createSessionMock = vi.spyOn(AdminAccountsDal, "createSession");
    const verifyLoginMock = vi.spyOn(Passkeys, "verifyLogin");
    const verifyRegistrationMock = vi.spyOn(Passkeys, "verifyRegistration");
    vi.spyOn(AdminAccountsDal, "updatePasskeyUse").mockResolvedValue();

    const passkey = {
      credentialId: "passkey",
      publicKey: "key",
      counter: 0,
      transports: [],
      createdAt: 1,
    };
    const account: AdminAccountsDal.DBAdminAccount = {
      _id: accountId,
      name: "bob",
      level: "moderator",
      createdAt: 1,
      passkeys: [passkey],
    };
    const loginChallenge = { challenge: "challenge", expiresAt: new Date() };
    const login = { challengeId: "id", credential: { id: "passkey" } };
    const registration = { ...login, invite: "invite" };

    beforeEach(() => {
      takeChallengeMock.mockReset().mockResolvedValue(loginChallenge);
      getByPasskeyMock.mockReset().mockResolvedValue(account);
      getByInviteMock.mockReset().mockResolvedValue(account);
      addPasskeyMock.mockReset().mockResolvedValue(true);
      createSessionMock
        .mockReset()
        .mockResolvedValue({ token: "session", expiresAt: 5 });
      verifyLoginMock.mockReset().mockResolvedValue(1);
      verifyRegistrationMock.mockReset().mockResolvedValue(passkey);
    });

    it("should sign in with a passkey", async () => {
      const { body } = await mockApp
        .post("/admin/login")
        .send(login)
        .expect(200);

      expect(body.data).toEqual({ session: "session", expiresAt: 5 });
      expect(createSessionMock).toHaveBeenCalledWith(accountId, "passkey");
      expect(auditMock).toHaveBeenCalledWith(
        expect.objectContaining({
          actor: "bob",
          action: "signIn",
          success: true,
        }),
      );
    });

    it("should log who fails to sign in, but not unknown passkeys", async () => {
      getByPasskeyMock.mockResolvedValueOnce(null);
      await mockApp.post("/admin/login").send(login).expect(401);
      expect(auditMock).not.toHaveBeenCalled();

      const failed = expect.objectContaining({
        actor: "bob",
        action: "signIn",
        success: false,
      });
      verifyLoginMock.mockResolvedValueOnce(null);
      await mockApp.post("/admin/login").send(login).expect(401);
      expect(auditMock).toHaveBeenLastCalledWith(failed);

      createSessionMock.mockRejectedValueOnce(
        new MonkeyError(403, "You're locked out"),
      );
      await mockApp.post("/admin/login").send(login).expect(403);
      expect(auditMock).toHaveBeenCalledTimes(2);
      expect(auditMock).toHaveBeenLastCalledWith(failed);
    });

    it("should refuse an unknown passkey, a wrong signature and a used or foreign challenge", async () => {
      const refused = async (): Promise<void> => {
        await mockApp.post("/admin/login").send(login).expect(401);
      };

      getByPasskeyMock.mockResolvedValueOnce(null);
      await refused();
      verifyLoginMock.mockResolvedValueOnce(null);
      await refused();
      takeChallengeMock.mockResolvedValueOnce(null);
      await refused();
      takeChallengeMock.mockResolvedValueOnce({ ...loginChallenge, accountId });
      await refused();

      expect(createSessionMock).not.toHaveBeenCalled();
    });

    it("should add a passkey with an invite", async () => {
      takeChallengeMock.mockResolvedValue({ ...loginChallenge, accountId });

      await mockApp.post("/admin/register").send(registration).expect(200);

      expect(addPasskeyMock).toHaveBeenCalledWith(accountId, "invite", passkey);
      expect(auditMock).toHaveBeenCalledWith(
        expect.objectContaining({ actor: "bob", action: "addPasskey" }),
      );
      // for the alert
      expect(importantLogMock).toHaveBeenCalledWith(
        "admin_action",
        { action: "addPasskey", success: true, target: "bob" },
        accountId.toHexString(),
      );
    });

    it("should refuse a used invite and a challenge of somebody else", async () => {
      const refused = async (): Promise<void> => {
        await mockApp.post("/admin/register").send(registration).expect(401);
      };

      await refused(); // a login's challenge
      takeChallengeMock.mockResolvedValue({
        ...loginChallenge,
        accountId: new ObjectId(),
      });
      await refused();
      takeChallengeMock.mockResolvedValue({ ...loginChallenge, accountId });
      getByInviteMock.mockResolvedValueOnce(null);
      await refused();
      addPasskeyMock.mockResolvedValueOnce(false);
      await refused();

      expect(createSessionMock).not.toHaveBeenCalled();
    });
  });

  describe("deploy", () => {
    const commit = "a".repeat(40);
    const passkey = {
      credentialId: "passkey",
      publicKey: "key",
      counter: 0,
      transports: [],
      createdAt: 1,
    };
    const challenge = {
      challenge: "challenge",
      accountId,
      confirms: `deploy backend ${commit}`,
      expiresAt: new Date(),
    };
    const takeChallengeMock = vi.spyOn(AdminAccountsDal, "takeChallenge");
    const verifyLoginMock = vi.spyOn(Passkeys, "verifyLogin");
    const startDeployMock = vi.spyOn(Deploys, "startDeploy");

    const deploy = async (credentialId = "passkey"): Promise<number> => {
      const { status } = await mockApp
        .post("/admin/deploys")
        .set("Authorization", "AdminSession 123")
        .send({
          target: "backend",
          commit,
          challengeId: "id",
          credential: { id: credentialId },
        });
      return status;
    };

    beforeEach(() => {
      signIn("owner");
      vi.spyOn(AdminAccountsDal, "updatePasskeyUse").mockResolvedValue();
      vi.spyOn(AdminAccountsDal, "get").mockResolvedValue({
        _id: accountId,
        name: "bob",
        level: "owner",
        createdAt: 1,
        passkeys: [passkey],
      });
      takeChallengeMock.mockReset().mockResolvedValue(challenge);
      verifyLoginMock.mockReset().mockResolvedValue(1);
      startDeployMock.mockReset().mockResolvedValue();
    });

    it("should deploy what the passkey confirmed", async () => {
      expect(await deploy()).toBe(200);
      expect(startDeployMock).toHaveBeenCalledWith("backend", commit);
      expect(auditMock).toHaveBeenCalledWith(
        expect.objectContaining({ action: "deploy", target: ["backend"] }),
      );
    });

    it("should refuse everything else, without ending the session", async () => {
      expect(await deploy("of somebody else")).toBe(403);
      verifyLoginMock.mockResolvedValueOnce(null);
      expect(await deploy()).toBe(403);

      for (const other of [
        null,
        { ...challenge, confirms: undefined },
        { ...challenge, confirms: `deploy tribe ${commit}` },
        { ...challenge, accountId: new ObjectId() },
      ]) {
        takeChallengeMock.mockResolvedValueOnce(other);
        expect(await deploy()).toBe(403);
      }
      expect(startDeployMock).not.toHaveBeenCalled();
    });
  });

  describe("private data", () => {
    const get = async (level: AdminLevel, path: string): Promise<string> => {
      signIn(level);
      const { body } = await mockApp
        .get(`/admin${path}`)
        .set("Authorization", "AdminSession 123")
        .expect(200);
      return JSON.stringify(body.data);
    };
    const expectOnlyForOwners = async (
      path: string,
      values: string[],
      levels: AdminLevel[] = ["admin"],
    ): Promise<void> => {
      for (const level of levels) {
        const data = await get(level, path);
        for (const value of values) expect(data).not.toContain(value);
      }
      const data = await get("owner", path);
      for (const value of values) expect(data).toContain(value);
    };

    it("should be hidden in logs", async () => {
      type Log = Awaited<ReturnType<typeof LogsDal.getUserLogs>>[number];
      const log = (event: string, message: Log["message"]): Log => ({
        _id: new ObjectId(),
        timestamp: 1,
        uid,
        event,
        message,
      });
      vi.spyOn(LogsDal, "getUserLogs").mockResolvedValue([
        log("user_data_requested", {
          ip: "2001:db8::1",
          agent: "iOS 18",
          device: "Apple iPhone",
        }),
        log("user_created", "bob bob+1@mail.example.com"),
        log("user_name_updated", "changed name from realname to bob"),
        log("other", "from 203.0.113.7 and 2001:db8::2, at 12:30:45"),
      ]);
      await expectOnlyForOwners(`/users/${uid}/logs`, [
        "2001:db8",
        "iOS 18",
        "iPhone",
        "mail.example.com",
        "realname",
        "203.0.113.7",
      ]);
      const data = await get("admin", `/users/${uid}/logs`);
      expect(data).toContain("bob [hidden]");
      expect(data).toContain("from [hidden] and [hidden], at 12:30:45");
    });

    it("should be hidden in the login", async () => {
      getPartialUserMock.mockResolvedValue({ email: "a@example.com" } as never);
      vi.spyOn(AuthUtils, "getAuthUser").mockResolvedValue({
        email: "b@example.com",
        metadata: {},
        providerData: [{ providerId: "google.com", email: "c@example.com" }],
      } as never);
      await expectOnlyForOwners(`/users/${uid}/login`, [
        "a@example.com",
        "b@example.com",
        "c@example.com",
      ]);
      expect(await get("admin", `/users/${uid}/login`)).toContain("google.com");
    });

    it("should be hidden in the user, their config, reports and errors", async () => {
      getPartialUserMock.mockResolvedValue({
        uid,
        name: "bob",
        email: "bob@example.com",
        streak: { length: 5, maxLength: 6, hourOffset: 7 },
        nameHistory: ["realname"],
        note: "ask alice@example.com",
      } as never);
      vi.spyOn(EventLogsDal, "getSlots").mockResolvedValue([]);
      await expectOnlyForOwners(
        `/users/${uid}`,
        ["realname", "hourOffset", "bob@example.com", "alice@example.com"],
        ["moderator", "admin"],
      );

      vi.spyOn(ConfigDal, "getConfig").mockResolvedValue({
        config: { theme: "dark", customBackground: "https://a.com/me.png" },
      } as never);
      await expectOnlyForOwners(`/users/${uid}/config`, ["me.png"]);

      vi.spyOn(ReportDal, "getAllReports").mockResolvedValue([
        { id: "1", type: "user", contentId: uid, comment: "is a@example.com" },
      ] as never);
      vi.spyOn(UserDal, "getNames").mockResolvedValue(new Map());
      await expectOnlyForOwners(
        "/reports",
        ["a@example.com"],
        ["moderator", "admin"],
      );

      vi.spyOn(ErrorsDal, "getPage").mockResolvedValue([
        {
          _id: "1",
          message: "failed for a@example.com",
          stack: "at 203.0.113.7",
          endpoint: "/users?email=b%40example.com",
        },
      ] as never);
      await expectOnlyForOwners("/errors", [
        "a@example.com",
        "203.0.113.7",
        "b%40example.com",
      ]);
    });
  });

  it("should not return the name that a result was saved with", async () => {
    signIn("moderator");
    getPartialUserMock.mockResolvedValue({ name: "bob" } as never);
    vi.spyOn(ResultDal, "getResult").mockResolvedValue({
      _id: new ObjectId(),
      name: "realname",
      wpm: 100,
    } as never);
    vi.spyOn(ResultDal, "getSimilarResults").mockResolvedValue([]);
    vi.spyOn(EventLogsDal, "getByResultId").mockResolvedValue(null);

    const { body } = await mockApp
      .get(`/admin/users/${uid}/results/${new ObjectId().toHexString()}`)
      .set("Authorization", "AdminSession 123")
      .expect(200);

    expect(body.data).toMatchObject({ userName: "bob", result: { wpm: 100 } });
    expect(JSON.stringify(body)).not.toContain("realname");
  });

  it("should log email searches without the email", async () => {
    signIn("owner");
    vi.spyOn(UserDal, "findUsers").mockResolvedValueOnce([
      { uid: "uid1", name: "user" },
    ] as never);

    await mockApp
      .post("/admin/users/find-by-email")
      .set("Authorization", "AdminSession 123")
      .send({ value: "user@example.com", partial: false })
      .expect(200);

    expect(auditMock).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "findUsersByEmail",
        target: ["uid1"],
      }),
    );
    expect(JSON.stringify(auditMock.mock.calls)).not.toContain("example.com");
  });

  describe("actions", () => {
    const post = (
      method: "post" | "put",
      path: string,
      body: object = {},
    ): ReturnType<typeof mockApp.post> =>
      mockApp[method](`/admin/users/${uid}${path}`)
        .set("Authorization", "AdminSession 123")
        .send(body);

    it("should ban as a moderator and add it to the audit log", async () => {
      signIn("moderator");
      getPartialUserMock.mockResolvedValue({ discordId: "1" } as any);
      const banMock = vi
        .spyOn(UserBan, "setUserBanned")
        .mockImplementation(async (_user, _banned, _config, onSaved) =>
          onSaved?.(),
        );

      await post("put", "/banned", { banned: true }).expect(200);

      expect(banMock).toHaveBeenCalledWith(
        { uid, discordId: "1" },
        true,
        expect.anything(),
        expect.any(Function),
      );
      expect(auditMock).toHaveBeenCalledExactlyOnceWith({
        actor: "bob",
        action: "setBanned",
        success: true,
        target: [uid],
        changes: [{ field: "banned", from: false, to: true }],
      });
    });

    it("should only delete a user with the right name, and log failures", async () => {
      signIn("owner");
      getPartialUserMock.mockResolvedValue({ name: "alice" } as any);
      const deleteMock = vi
        .spyOn(UserDeletion, "deleteUserAccount")
        .mockResolvedValue(undefined);

      await post("post", "/delete", { confirmName: "bob" }).expect(409);
      expect(deleteMock).not.toHaveBeenCalled();
      expect(auditMock).toHaveBeenCalledWith(
        expect.objectContaining({ action: "deleteUser", success: false }),
      );
      // the alerts for many bans and deletions read this
      expect(importantLogMock).toHaveBeenCalledWith(
        "admin_action",
        { action: "deleteUser", success: false, target: uid },
        accountId.toHexString(),
      );

      await post("post", "/delete", { confirmName: "alice" }).expect(200);
      expect(deleteMock).toHaveBeenCalledWith(uid, expect.anything());

      // trying again after it failed halfway
      deleteMock.mockClear();
      getPartialUserMock.mockRejectedValue(new MonkeyError(404, "not found"));
      await post("post", "/delete", { confirmName: "alice" }).expect(200);
      expect(deleteMock).toHaveBeenCalledTimes(1);

      deleteMock.mockClear();
      getPartialUserMock.mockRejectedValue(new Error("no connection"));
      await post("post", "/delete", { confirmName: "alice" }).expect(500);
      expect(deleteMock).not.toHaveBeenCalled();
    });

    it("should log a name change even if the rest of it fails", async () => {
      signIn("admin");
      getPartialUserMock.mockResolvedValue({ name: "alice" } as any);
      vi.spyOn(UserDal, "updateName").mockResolvedValue();
      vi.spyOn(UserDal, "flagForNameChange").mockRejectedValueOnce(
        new Error("no connection"),
      );

      await post("post", "/reset-name").expect(500);

      expect(auditMock).toHaveBeenCalledWith(
        expect.objectContaining({
          success: false,
          changes: [{ field: "name", from: "alice", to: expect.any(String) }],
        }),
      );
    });

    it("should delete the event log of a result first", async () => {
      signIn("admin");
      const logMock = vi
        .spyOn(EventLogsDal, "deleteByResultId")
        .mockRejectedValueOnce(new Error("no connection"))
        .mockResolvedValue();
      const resultMock = vi
        .spyOn(ResultDal, "deleteResult")
        .mockResolvedValue({ wpm: 100 } as any);
      const path = `/results/${new ObjectId().toHexString()}`;
      const remove = (): ReturnType<typeof mockApp.delete> =>
        mockApp
          .delete(`/admin/users/${uid}${path}`)
          .set("Authorization", "AdminSession 123");

      await remove().expect(500);
      expect(resultMock).not.toHaveBeenCalled();
      await remove().expect(200);
      expect(logMock).toHaveBeenCalledTimes(2);
    });

    it.each([
      [true, "approved"],
      [false, "denied"],
    ])(
      "should delete handled reports and tell who sent them (accept: %s)",
      async (accept, result) => {
        signIn("moderator");
        vi.spyOn(ReportDal, "getReports").mockResolvedValue([
          { id: "1", uid, type: "user", contentId: "2", reason: "Cheating" },
        ] as any);
        const deleteMock = vi
          .spyOn(ReportDal, "deleteReports")
          .mockResolvedValue();
        const inboxMock = vi.spyOn(UserDal, "addToInbox").mockResolvedValue();

        await mockApp
          .post("/admin/reports/handle")
          .set("Authorization", "AdminSession 123")
          .send({ reportIds: ["1"], accept })
          .expect(200);

        expect(deleteMock).toHaveBeenCalledWith(["1"]);
        expect(inboxMock).toHaveBeenCalledWith(
          uid,
          [expect.objectContaining({ subject: `Report ${result}` })],
          expect.anything(),
        );
      },
    );

    it("should only send positive xp", async () => {
      signIn("owner");

      for (const item of [0, -5]) {
        const { body } = await mockApp
          .post(`/admin/users/${uid}/rewards`)
          .set("Authorization", "AdminSession 123")
          .send({ subject: "a", body: "b", rewards: [{ type: "xp", item }] })
          .expect(422);
        expect(body.validationErrors).toEqual([
          '"rewards" XP has to be more than 0',
        ]);
      }
    });

    it("should not remove the only way to sign in", async () => {
      signIn("owner");
      const unlinkMock = vi
        .spyOn(AuthUtils, "unlinkProvider")
        .mockResolvedValue();
      const getAuthUserMock = vi.spyOn(AuthUtils, "getAuthUser");
      const google = { providerId: "google.com" };

      getAuthUserMock.mockResolvedValue({ providerData: [google] } as any);
      await post("post", "/remove-google").expect(409);
      expect(unlinkMock).not.toHaveBeenCalled();

      getAuthUserMock.mockResolvedValue({
        providerData: [google, { providerId: "password" }],
      } as any);
      await post("post", "/remove-google").expect(200);
      expect(unlinkMock).toHaveBeenCalledWith(uid, "google.com");
    });

    it("should not change the email or sign out without a login", async () => {
      signIn("owner");
      getPartialUserMock.mockResolvedValue({ email: "a@example.com" } as any);
      vi.spyOn(UserDal, "findUsers").mockResolvedValue([]);
      vi.spyOn(AuthUtils, "getAuthUser").mockResolvedValue(null);
      const updateMock = vi.spyOn(UserDal, "updateEmail");
      const revokeMock = vi.spyOn(AuthUtils, "revokeTokensByUid");

      await post("put", "/email", { email: "b@example.com" }).expect(404);
      await post("post", "/sign-out").expect(404);

      expect(updateMock).not.toHaveBeenCalled();
      expect(revokeMock).not.toHaveBeenCalled();
    });

    it("should never return an added password", async () => {
      signIn("owner");
      vi.spyOn(AuthUtils, "getAuthUser").mockResolvedValue({
        email: "alice@example.com",
        providerData: [{ providerId: "google.com" }],
      } as any);
      vi.spyOn(AuthUtils, "addRandomPassword").mockResolvedValue();
      const resetMock = vi
        .spyOn(AuthUtils, "sendPasswordResetEmail")
        .mockResolvedValue();

      const { body } = await post("post", "/add-password").expect(200);

      expect(body.data).toBeNull();
      expect(resetMock).toHaveBeenCalledWith("alice@example.com");

      resetMock.mockRejectedValueOnce(new Error("queue is down"));
      const failed = await post("post", "/add-password").expect(500);
      expect(failed.body.message).toContain("Password added, but");
    });

    it("should only let owners edit a note with private details", async () => {
      getPartialUserMock.mockResolvedValue({ note: "a@example.com" } as any);
      const noteMock = vi.spyOn(UserDal, "setNote").mockResolvedValue();

      signIn("moderator");
      await post("put", "/note", { note: "[hidden] hi" }).expect(409);
      expect(noteMock).not.toHaveBeenCalled();

      signIn("owner");
      await post("put", "/note", { note: "a@example.com hi" }).expect(200);

      signIn("moderator");
      getPartialUserMock.mockResolvedValue({ note: "fine" } as any);
      await post("put", "/note", { note: "hi" }).expect(200);
    });

    it("should sign out only after the new email is saved", async () => {
      signIn("owner");
      getPartialUserMock.mockResolvedValue({ email: "a@example.com" } as any);
      vi.spyOn(UserDal, "findUsers").mockResolvedValue([]);
      vi.spyOn(AuthUtils, "getAuthUser").mockResolvedValue({} as any);
      vi.spyOn(AuthUtils, "updateUserEmail").mockResolvedValue({} as any);
      const updateMock = vi
        .spyOn(UserDal, "updateEmail")
        .mockResolvedValue(true);
      vi.spyOn(AuthUtils, "revokeTokensByUid").mockRejectedValueOnce(
        new Error("no answer"),
      );

      const { body } = await post("put", "/email", {
        email: "b@example.com",
      }).expect(500);

      expect(body.message).toContain("Email changed, but");
      expect(updateMock).toHaveBeenCalledWith(uid, "b@example.com");
      expect(auditMock).toHaveBeenCalledWith(
        expect.objectContaining({
          success: false,
          changes: [
            { field: "email", from: "a@example.com", to: "b@example.com" },
          ],
        }),
      );
    });
  });
});
