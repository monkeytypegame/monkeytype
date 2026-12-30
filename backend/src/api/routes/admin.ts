// import joi from "joi";

import * as AdminController from "../controllers/admin";
import { adminContract } from "@monkeytype/contracts/admin";
import { initServer } from "@ts-rest/express";
import { callController } from "../ts-rest-adapter";
import { withAuditLog } from "../admin-audit";

const s = initServer();
export default s.router(adminContract, {
  test: {
    handler: async (r) => callController(AdminController.test)(r),
  },
  toggleBan: {
    handler: async (r) =>
      callController(
        withAuditLog(
          "toggleBan",
          (req) => req.body.uid,
          AdminController.toggleBan,
        ),
      )(r),
  },
  clearStreakHourOffset: {
    handler: async (r) =>
      callController(
        withAuditLog(
          "clearStreakHourOffset",
          (req) => req.body.uid,
          AdminController.clearStreakHourOffset,
        ),
      )(r),
  },
  deleteUser: {
    handler: async (r) =>
      callController(
        withAuditLog(
          "deleteUser",
          (req) => req.body.uid,
          AdminController.deleteUser,
        ),
      )(r),
  },
  acceptReports: {
    handler: async (r) =>
      callController(
        withAuditLog(
          "acceptReports",
          (req) => req.body.reports.map((it) => it.reportId),
          AdminController.acceptReports,
        ),
      )(r),
  },
  rejectReports: {
    handler: async (r) =>
      callController(
        withAuditLog(
          "rejectReports",
          (req) => req.body.reports.map((it) => it.reportId),
          AdminController.rejectReports,
        ),
      )(r),
  },
  sendForgotPasswordEmail: {
    handler: async (r) =>
      callController(
        withAuditLog(
          "sendForgotPasswordEmail",
          (req) => req.body.email,
          AdminController.sendForgotPasswordEmail,
        ),
      )(r),
  },
  getSavedEventLog: {
    handler: async (r) =>
      callController(
        withAuditLog(
          "getSavedEventLog",
          (req) => req.query.uid,
          AdminController.getSavedEventLog,
        ),
      )(r),
  },
});
