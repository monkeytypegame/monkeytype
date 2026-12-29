import { initContract } from "@ts-rest/core";
import { z } from "zod";
import { IdSchema } from "@monkeytype/schemas/util";
import { LanguageSchema } from "@monkeytype/schemas/languages";
import {
  SavedEventLogSlotSchema,
  CompressedEventLogSchema,
} from "@monkeytype/schemas/event-log";
import {
  CommonResponses,
  meta,
  MonkeyClientError,
  MonkeyResponseSchema,
  responseWithData,
} from "./util/api";

export const ToggleBanRequestSchema = z
  .object({
    uid: IdSchema,
  })
  .strict();
export type ToggleBanRequest = z.infer<typeof ToggleBanRequestSchema>;

export const ClearStreakHourOffsetRequestSchema = z
  .object({
    uid: IdSchema,
  })
  .strict();
export type ClearStreakHourOffsetRequest = z.infer<
  typeof ClearStreakHourOffsetRequestSchema
>;

export const ToggleBanResponseSchema = responseWithData(
  z.object({
    banned: z.boolean(),
  }),
).strict();
export type ToggleBanResponse = z.infer<typeof ToggleBanResponseSchema>;

export const DeleteUserRequestSchema = z
  .object({
    uid: IdSchema,
  })
  .strict();
export type DeleteUserRequest = z.infer<typeof DeleteUserRequestSchema>;

export const AcceptReportsRequestSchema = z
  .object({
    reports: z.array(z.object({ reportId: z.string() }).strict()).nonempty(),
  })
  .strict();
export type AcceptReportsRequest = z.infer<typeof AcceptReportsRequestSchema>;

export const RejectReportsRequestSchema = z
  .object({
    reports: z
      .array(
        z
          .object({ reportId: z.string(), reason: z.string().optional() })
          .strict(),
      )
      .nonempty(),
  })
  .strict();
export type RejectReportsRequest = z.infer<typeof RejectReportsRequestSchema>;

export const SendForgotPasswordEmailRequestSchema = z
  .object({
    email: z.string().email(),
  })
  .strict();
export type SendForgotPasswordEmailRequest = z.infer<
  typeof SendForgotPasswordEmailRequestSchema
>;

export const GetSavedEventLogQuerySchema = z
  .object({
    uid: IdSchema,
    slot: SavedEventLogSlotSchema.default("time60"),
  })
  .strict();
export type GetSavedEventLogQuery = z.infer<typeof GetSavedEventLogQuerySchema>;

export const GetSavedEventLogResponseSchema = responseWithData(
  z.object({
    uid: IdSchema,
    slot: SavedEventLogSlotSchema,
    wpm: z.number(),
    acc: z.number(),
    timestamp: z.number().int(),
    resultId: IdSchema,
    language: LanguageSchema,
    punctuation: z.boolean(),
    numbers: z.boolean(),
    // as uploaded: the event log viewer decompresses it
    eventLog: CompressedEventLogSchema,
  }),
);
export type GetSavedEventLogResponse = z.infer<
  typeof GetSavedEventLogResponseSchema
>;

export const GetTribeAdminTicketResponseSchema = responseWithData(
  z.object({
    ticket: z.string(),
  }),
);
export type GetTribeAdminTicketResponse = z.infer<
  typeof GetTribeAdminTicketResponseSchema
>;

const c = initContract();
export const adminContract = c.router(
  {
    test: {
      summary: "test permission",
      description: "Check for admin permission for the current user",
      method: "GET",
      path: "",
      responses: {
        200: MonkeyResponseSchema,
      },
    },
    toggleBan: {
      summary: "toggle user ban",
      description: "Ban an unbanned user or unban a banned user.",
      method: "POST",
      path: "/toggleBan",
      body: ToggleBanRequestSchema,
      responses: {
        200: ToggleBanResponseSchema,
      },
    },
    clearStreakHourOffset: {
      summary: "clear streak hour offset",
      description: "Clear the streak hour offset for a user",
      method: "POST",
      path: "/clearStreakHourOffset",
      body: ClearStreakHourOffsetRequestSchema,
      responses: {
        200: MonkeyResponseSchema,
      },
    },
    deleteUser: {
      summary: "delete user",
      description:
        "Delete the account of the given user, including all their data.",
      method: "POST",
      path: "/deleteUser",
      body: DeleteUserRequestSchema,
      responses: {
        200: MonkeyResponseSchema,
      },
    },
    acceptReports: {
      summary: "accept reports",
      description: "Accept one or many reports",
      method: "POST",
      path: "/report/accept",
      body: AcceptReportsRequestSchema,
      responses: {
        200: MonkeyResponseSchema,
      },
    },
    rejectReports: {
      summary: "reject reports",
      description: "Reject one or many reports",
      method: "POST",
      path: "/report/reject",
      body: RejectReportsRequestSchema,
      responses: {
        200: MonkeyResponseSchema,
      },
    },
    sendForgotPasswordEmail: {
      summary: "send forgot password email",
      description: "Send a forgot password email to the given user email",
      method: "POST",
      path: "/sendForgotPasswordEmail",
      body: SendForgotPasswordEmailRequestSchema,
      responses: {
        200: MonkeyResponseSchema,
      },
    },
    getSavedEventLog: {
      summary: "get saved event log",
      description:
        "Get a user's saved event log in a slot (their fastest result's matching that configured key, eg. `time60`), compressed.",
      method: "GET",
      path: "/eventLogs",
      query: GetSavedEventLogQuerySchema,
      responses: {
        200: GetSavedEventLogResponseSchema,
        404: MonkeyClientError.describe("No saved event log"),
      },
    },
    getTribeTicket: {
      summary: "get tribe admin ticket",
      description:
        "Signed proof for the tribe server that the current user is an admin, valid for 5 minutes.",
      method: "GET",
      path: "/tribeTicket",
      responses: {
        200: GetTribeAdminTicketResponseSchema,
        503: MonkeyClientError.describe("Tribe tickets are not configured"),
      },
    },
  },
  {
    pathPrefix: "/admin",
    strictStatusCodes: true,
    metadata: meta({
      openApiTags: "admin",
      authenticationOptions: { noCache: true },
      rateLimit: "adminLimit",
      requirePermission: "admin",
      requireConfiguration: {
        path: "admin.endpointsEnabled",
        invalidMessage: "Admin endpoints are currently disabled.",
      },
    }),

    commonResponses: CommonResponses,
  },
);
