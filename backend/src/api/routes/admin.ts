import { adminContract } from "@monkeytype/contracts/admin";
import { initServer } from "@ts-rest/express";
import { withAuditLog } from "../admin-audit";
import * as AccessController from "../controllers/admin-access";
import * as AdminController from "../controllers/admin";
import * as ConfigurationController from "../controllers/configuration";
import { callController } from "../ts-rest-adapter";

const byUid = (req: { params: { uid: string } }): string => req.params.uid;
const byId = (req: { params: { id: string } }): string => req.params.id;

const s = initServer();
export default s.router(adminContract, {
  getLoginOptions: {
    handler: async (r) => callController(AccessController.getLoginOptions)(r),
  },
  login: {
    handler: async (r) => callController(AccessController.login)(r),
  },
  getRegistrationOptions: {
    handler: async (r) =>
      callController(AccessController.getRegistrationOptions)(r),
  },
  register: {
    handler: async (r) => callController(AccessController.register)(r),
  },
  getMe: {
    handler: async (r) => callController(AccessController.getMe)(r),
  },
  logout: {
    handler: async (r) => callController(AccessController.logout)(r),
  },
  getAdmins: {
    handler: async (r) => callController(AccessController.getAdmins)(r),
  },
  addAdmin: {
    handler: async (r) =>
      callController(
        withAuditLog(
          "addAdmin",
          (req) => req.body.name,
          AccessController.addAdmin,
        ),
      )(r),
  },
  createInvite: {
    handler: async (r) =>
      callController(
        withAuditLog("createInvite", byId, AccessController.createInvite),
      )(r),
  },
  setAdminLevel: {
    handler: async (r) =>
      callController(
        withAuditLog("setAdminLevel", byId, AccessController.setAdminLevel),
      )(r),
  },
  removeAdmin: {
    handler: async (r) =>
      callController(
        withAuditLog("removeAdmin", byId, AccessController.removeAdmin),
      )(r),
  },
  removePasskey: {
    handler: async (r) =>
      callController(
        withAuditLog("removePasskey", byId, AccessController.removePasskey),
      )(r),
  },
  lockAdmins: {
    handler: async (r) =>
      callController(
        withAuditLog("lockAdmins", () => [], AccessController.lockAdmins),
      )(r),
  },
  unlockAdmin: {
    handler: async (r) =>
      callController(
        withAuditLog("unlockAdmin", byId, AccessController.unlockAdmin),
      )(r),
  },
  findUsers: {
    handler: async (r) => callController(AdminController.findUsers)(r),
  },
  findUsersByEmail: {
    handler: async (r) => callController(AdminController.findUsersByEmail)(r),
  },
  getUser: {
    handler: async (r) => callController(AdminController.getUser)(r),
  },
  getUserLogin: {
    handler: async (r) => callController(AdminController.getUserLogin)(r),
  },
  getUserConfig: {
    handler: async (r) => callController(AdminController.getUserConfig)(r),
  },
  getUserLogs: {
    handler: async (r) => callController(AdminController.getUserLogs)(r),
  },
  getUserResults: {
    handler: async (r) => callController(AdminController.getUserResults)(r),
  },
  getReports: {
    handler: async (r) => callController(AdminController.getReports)(r),
  },
  getLinks: {
    handler: async (r) => callController(AdminController.getLinks)(r),
  },
  getSystem: {
    handler: async (r) => callController(AdminController.getSystem)(r),
  },
  getDeploys: {
    handler: async (r) => callController(AdminController.getDeploys)(r),
  },
  getDeployOptions: {
    handler: async (r) => callController(AdminController.getDeployOptions)(r),
  },
  deploy: {
    handler: async (r) =>
      callController(
        withAuditLog(
          "deploy",
          (req) => req.body.target,
          AdminController.deploy,
        ),
      )(r),
  },
  getTools: {
    handler: async (r) => callController(AdminController.getTools)(r),
  },
  addTool: {
    handler: async (r) =>
      callController(
        withAuditLog(
          "addTool",
          (req) => req.body.name,
          AdminController.addTool,
        ),
      )(r),
  },
  deleteTool: {
    handler: async (r) =>
      callController(
        withAuditLog("deleteTool", byId, AdminController.deleteTool),
      )(r),
  },
  getErrors: {
    handler: async (r) => callController(AdminController.getErrors)(r),
  },
  // adds itself to the audit log
  updateConfiguration: {
    handler: async (r) =>
      callController(AdminController.updateConfiguration)(r),
  },
  getAuditLog: {
    handler: async (r) => callController(AdminController.getAuditLog)(r),
  },
  setBanned: {
    handler: async (r) =>
      callController(
        withAuditLog("setBanned", byUid, AdminController.setBanned),
      )(r),
  },
  setCanReport: {
    handler: async (r) =>
      callController(
        withAuditLog("setCanReport", byUid, AdminController.setCanReport),
      )(r),
  },
  setNote: {
    handler: async (r) =>
      callController(withAuditLog("setNote", byUid, AdminController.setNote))(
        r,
      ),
  },
  resetName: {
    handler: async (r) =>
      callController(
        withAuditLog("resetName", byUid, AdminController.resetName),
      )(r),
  },
  sendMail: {
    handler: async (r) =>
      callController(withAuditLog("sendMail", byUid, AdminController.sendMail))(
        r,
      ),
  },
  sendRewards: {
    handler: async (r) =>
      callController(
        withAuditLog("sendRewards", byUid, AdminController.sendRewards),
      )(r),
  },
  deletePersonalBest: {
    handler: async (r) =>
      callController(
        withAuditLog(
          "deletePersonalBest",
          byUid,
          AdminController.deletePersonalBest,
        ),
      )(r),
  },
  setEmail: {
    handler: async (r) =>
      callController(withAuditLog("setEmail", byUid, AdminController.setEmail))(
        r,
      ),
  },
  sendPasswordReset: {
    handler: async (r) =>
      callController(
        withAuditLog(
          "sendPasswordReset",
          byUid,
          AdminController.sendPasswordReset,
        ),
      )(r),
  },
  addPassword: {
    handler: async (r) =>
      callController(
        withAuditLog("addPassword", byUid, AdminController.addPassword),
      )(r),
  },
  removeGoogleLogin: {
    handler: async (r) =>
      callController(
        withAuditLog(
          "removeGoogleLogin",
          byUid,
          AdminController.removeGoogleLogin,
        ),
      )(r),
  },
  signOutUser: {
    handler: async (r) =>
      callController(
        withAuditLog("signOutUser", byUid, AdminController.signOutUser),
      )(r),
  },
  resetUserConfig: {
    handler: async (r) =>
      callController(
        withAuditLog("resetUserConfig", byUid, AdminController.resetUserConfig),
      )(r),
  },
  clearStreakHourOffset: {
    handler: async (r) =>
      callController(
        withAuditLog(
          "clearStreakHourOffset",
          byUid,
          AdminController.clearStreakHourOffset,
        ),
      )(r),
  },
  deleteUser: {
    handler: async (r) =>
      callController(
        withAuditLog("deleteUser", byUid, AdminController.deleteUser),
      )(r),
  },
  inspectResult: {
    handler: async (r) =>
      callController(
        withAuditLog(
          "inspectResult",
          (req) => [req.params.uid, req.params.resultId],
          AdminController.inspectResult,
        ),
      )(r),
  },
  deleteResult: {
    handler: async (r) =>
      callController(
        withAuditLog(
          "deleteResult",
          (req) => [req.params.uid, req.params.resultId],
          AdminController.deleteResult,
        ),
      )(r),
  },
  handleReports: {
    handler: async (r) =>
      callController(
        withAuditLog(
          "handleReports",
          (req) => [...req.body.reportIds],
          AdminController.handleReports,
        ),
      )(r),
  },
  deleteReports: {
    handler: async (r) =>
      callController(
        withAuditLog(
          "deleteReports",
          (req) => [...req.body.reportIds],
          AdminController.deleteReports,
        ),
      )(r),
  },
  addPsa: {
    handler: async (r) =>
      callController(withAuditLog("addPsa", () => [], AdminController.addPsa))(
        r,
      ),
  },
  deletePsa: {
    handler: async (r) =>
      callController(
        withAuditLog("deletePsa", byId, AdminController.deletePsa),
      )(r),
  },
  addLink: {
    handler: async (r) =>
      callController(
        withAuditLog(
          "addLink",
          (req) => req.body.path,
          AdminController.addLink,
        ),
      )(r),
  },
  deleteLink: {
    handler: async (r) =>
      callController(
        withAuditLog(
          "deleteLink",
          (req) => req.params.path,
          AdminController.deleteLink,
        ),
      )(r),
  },
  getConfiguration: {
    handler: async (r) =>
      callController(ConfigurationController.getConfiguration)(r),
  },
  getConfigurationSchema: {
    handler: async (r) => callController(ConfigurationController.getSchema)(r),
  },
});
