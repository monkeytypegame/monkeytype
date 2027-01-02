import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { setup } from "../../__testData__/controller-test";
import {
  BASE_CONFIGURATION,
  CONFIGURATION_FORM_SCHEMA,
} from "../../../src/constants/base-configuration";
import * as Configuration from "../../../src/init/configuration";
import type { Configuration as ConfigurationType } from "@monkeytype/schemas/configuration";
import * as Misc from "../../../src/utils/misc";
import * as AdminAccountsDal from "../../../src/dal/admin-accounts";
import * as AdminAuditDal from "../../../src/dal/admin-audit";
import * as AdminUuids from "../../../src/dal/admin-uids";
import * as LogsDal from "../../../src/dal/logs";

const { mockApp, uid, mockAuth } = setup();

describe("Configuration Controller", () => {
  const isDevEnvironmentMock = vi.spyOn(Misc, "isDevEnvironment");

  const isAdminMock = vi.spyOn(AdminUuids, "isAdmin");

  beforeEach(() => {
    isAdminMock.mockClear();

    isDevEnvironmentMock.mockClear();

    isDevEnvironmentMock.mockReturnValue(true);
    isAdminMock.mockResolvedValue(true);
  });

  describe("getConfiguration", () => {
    it("should get without authentication", async () => {
      //GIVEN

      //WHEN
      const { body } = await mockApp.get("/configuration").expect(200);

      //THEN
      expect(body).toEqual({
        message: "Configuration retrieved",
        data: BASE_CONFIGURATION,
      });
    });
  });

  describe("getConfigurationSchema", () => {
    it("should get without authentication on dev", async () => {
      //GIVEN
      mockAuth.noAuth();
      //WHEN
      const { body } = await mockApp.get("/configuration/schema").expect(200);

      //THEN
      expect(body).toEqual({
        message: "Configuration schema retrieved",
        data: CONFIGURATION_FORM_SCHEMA,
      });
    });

    it("should fail without authentication on prod", async () => {
      //GIVEN
      isDevEnvironmentMock.mockReturnValue(false);

      //WHEN
      await mockApp.get("/configuration/schema").expect(401);
    });
    it("should get with authentication on prod", async () => {
      //GIVEN
      isDevEnvironmentMock.mockReturnValue(false);

      //WHEN
      const { body } = await mockApp
        .get("/configuration/schema")
        .set("Authorization", "Bearer 123456789")
        .expect(200);

      //THEN
      expect(body).toEqual({
        message: "Configuration schema retrieved",
        data: CONFIGURATION_FORM_SCHEMA,
      });

      mockAuth.expectToHaveBeenCalled();
    });
    it("should fail with non-admin user on prod", async () => {
      //GIVEN
      isDevEnvironmentMock.mockReturnValue(false);
      isAdminMock.mockResolvedValue(false);

      //WHEN
      const { body } = await mockApp
        .get("/configuration/schema")
        .set("Authorization", "Bearer 123456789")
        .expect(403);

      //THEN
      expect(body.message).toEqual("You don't have permission to do this.");
      mockAuth.expectToHaveBeenCalled();
      expect(isAdminMock).toHaveBeenCalledWith(uid);
    });
  });

  describe("updateConfiguration", () => {
    const patchConfigurationMock = vi.spyOn(
      Configuration,
      "patchConfiguration",
    );
    const getCachedConfigurationMock = vi.spyOn(
      Configuration,
      "getCachedConfiguration",
    );
    const addImportantLogMock = vi.spyOn(LogsDal, "addImportantLog");

    /** The configuration that is live once the update is done. */
    function mockUpdatedConfiguration(updated: ConfigurationType): void {
      patchConfigurationMock.mockImplementation(async () => {
        getCachedConfigurationMock.mockResolvedValue(updated);
        return true;
      });
    }

    afterEach(() => {
      getCachedConfigurationMock.mockReset();
    });

    beforeEach(() => {
      addImportantLogMock.mockClear();
      addImportantLogMock.mockResolvedValue();
      patchConfigurationMock.mockClear();
      patchConfigurationMock.mockResolvedValue(true);
    });

    it("should update without authentication on dev", async () => {
      //GIVEN
      mockAuth.noAuth();
      const patch = {
        users: {
          premium: {
            enabled: true,
          },
        },
      } as Partial<ConfigurationType>;

      //WHEN
      const { body } = await mockApp
        .patch("/configuration")
        .send({ configuration: patch })
        .expect(200);

      //THEN
      expect(body).toEqual({
        message: "Configuration updated",
        data: null,
      });

      expect(patchConfigurationMock).toHaveBeenCalledWith(patch);
    });

    it("should fail update without authentication on prod", async () => {
      //GIVEN
      mockAuth.noAuth();
      isDevEnvironmentMock.mockReturnValue(false);

      //WHEN
      await mockApp
        .patch("/configuration")
        .send({ configuration: {} })
        .expect(401);

      //THEN
      expect(patchConfigurationMock).not.toHaveBeenCalled();
    });
    it("should not update on prod, not even for admins", async () => {
      //GIVEN
      isDevEnvironmentMock.mockReturnValue(false);

      //WHEN
      await mockApp
        .patch("/configuration")
        .set("Authorization", "Bearer 123456789")
        .send({ configuration: {} })
        .expect(503);

      //THEN
      expect(patchConfigurationMock).not.toHaveBeenCalled();
    });

    it("should update from the admin panel on prod", async () => {
      //GIVEN
      isDevEnvironmentMock.mockReturnValue(false);
      vi.spyOn(AdminAccountsDal, "getSession").mockResolvedValueOnce({
        accountId: "account",
        name: "bob",
        level: "owner",
      });

      //WHEN
      await mockApp
        .patch("/admin/configuration")
        .set("Authorization", "AdminSession 123")
        .send({ configuration: {} })
        .expect(200);

      //THEN
      expect(patchConfigurationMock).toHaveBeenCalled();
    });

    it("should fail for non admin users on prod", async () => {
      //GIVEN
      isDevEnvironmentMock.mockReturnValue(false);
      isAdminMock.mockResolvedValue(false);

      //WHEN
      await mockApp
        .patch("/configuration")
        .set("Authorization", "Bearer 123456789")
        .send({ configuration: {} })
        .expect(403);

      //THEN
      expect(patchConfigurationMock).not.toHaveBeenCalled();
      expect(isAdminMock).toHaveBeenCalledWith(uid);
    });

    it("should log who changed what", async () => {
      //GIVEN
      const updated = structuredClone(BASE_CONFIGURATION);
      updated.users.signUp = true;
      updated.rateLimiting.badAuthentication.flaggedStatusCodes = [401];
      mockUpdatedConfiguration(updated);

      //WHEN
      await mockApp
        .patch("/configuration")
        .set("Authorization", "Bearer 123456789")
        .send({ configuration: { users: { signUp: true } } })
        .expect(200);

      //THEN
      expect(addImportantLogMock).toHaveBeenCalledExactlyOnceWith(
        "configuration_updated",
        {
          changes: [
            "users.signUp: false -> true",
            "rateLimiting.badAuthentication.flaggedStatusCodes: [] -> [401]",
          ],
        },
        uid,
      );
    });

    it("should not mix up the changes of two updates at once", async () => {
      //GIVEN
      let current = structuredClone(BASE_CONFIGURATION);
      vi.spyOn(Configuration, "getCachedConfiguration").mockImplementation(
        async () => current,
      );
      patchConfigurationMock.mockImplementation(async (changes) => {
        await new Promise((resolve) => setTimeout(resolve, 20));
        current = structuredClone(current);
        Object.assign(current.users, changes.users);
        Object.assign(current, { maintenance: changes.maintenance ?? false });
        return true;
      });
      const patch = async (configuration: object): Promise<unknown> =>
        mockApp
          .patch("/configuration")
          .set("Authorization", "Bearer 123456789")
          .send({ configuration })
          .expect(200);

      //WHEN
      await Promise.all([
        patch({ users: { signUp: true } }),
        patch({ maintenance: true }),
      ]);

      //THEN
      const logged = addImportantLogMock.mock.calls.map(([, it]) => it);
      expect(logged).toHaveLength(2);
      expect(logged).toContainEqual({
        changes: ["users.signUp: false -> true"],
      });
      expect(logged).toContainEqual({
        changes: ["maintenance: false -> true"],
      });
    });

    it("should not log if nothing changed", async () => {
      await mockApp
        .patch("/configuration")
        .set("Authorization", "Bearer 123456789")
        .send({ configuration: {} })
        .expect(200);

      expect(addImportantLogMock).not.toHaveBeenCalled();
    });

    it("should only add to the audit log if the update failed", async () => {
      //GIVEN
      const auditMock = vi.spyOn(AdminAuditDal, "add").mockResolvedValue();
      auditMock.mockClear();
      patchConfigurationMock.mockResolvedValue(false);

      //WHEN
      await mockApp
        .patch("/configuration")
        .set("Authorization", "Bearer 123456789")
        .send({ configuration: { users: { signUp: true } } })
        .expect(500);

      //THEN
      expect(addImportantLogMock).not.toHaveBeenCalled();
      expect(auditMock).toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining({
          actor: uid,
          action: "updateConfiguration",
          success: false,
        }),
      );
    });
  });
});
