import { initContract } from "@ts-rest/core";
import { z } from "zod";
import {
  AdminAccountNameSchema,
  AdminAccountSchema,
  AdminLevelSchema,
} from "@monkeytype/schemas/admin";
import {
  CompressedEventLogSchema,
  SavedEventLogSlotSchema,
} from "@monkeytype/schemas/event-log";
import { PartialConfigSchema } from "@monkeytype/schemas/configs";
import { PSASchema } from "@monkeytype/schemas/psas";
import {
  ResultMinifiedSchema,
  ResultSchema,
} from "@monkeytype/schemas/results";
import {
  Mode2Schema,
  ModeSchema,
  PersonalBestsSchema,
} from "@monkeytype/schemas/shared";
import {
  AllRewardsSchema,
  UserEmailSchema,
  UserSchema,
} from "@monkeytype/schemas/users";
import { IdSchema } from "@monkeytype/schemas/util";
import {
  GetConfigurationResponseSchema,
  ConfigurationSchemaResponseSchema,
  PatchConfigurationRequestSchema,
} from "./configuration";
import {
  CommonResponses,
  meta,
  MonkeyClientError,
  MonkeyResponseSchema,
  responseWithData,
  responseWithNullableData,
} from "./util/api";

const TimestampSchema = z.number().int().nonnegative();
// defined by firebase
const UidSchema = z.string().min(1).max(128);

const UidParamsSchema = z.object({ uid: UidSchema });
export type AdminUidParams = z.infer<typeof UidParamsSchema>;

const ObjectIdSchema = z.string().regex(/^[0-9a-f]{24}$/, "Invalid id");

const ResultParamsSchema = UidParamsSchema.extend({
  resultId: ObjectIdSchema,
});
export type AdminResultParams = z.infer<typeof ResultParamsSchema>;

const IdParamsSchema = z.object({ id: ObjectIdSchema });
export type AdminIdParams = z.infer<typeof IdParamsSchema>;

const PasskeyParamsSchema = IdParamsSchema.extend({
  credentialId: z
    .string()
    .regex(/^[\w-]+$/)
    .max(1400),
});
export type AdminPasskeyParams = z.infer<typeof PasskeyParamsSchema>;

const OffsetSchema = z.number().int().nonnegative().default(0);
const PageQuerySchema = z.object({ offset: OffsetSchema }).strict();
export type AdminPageQuery = z.infer<typeof PageQuerySchema>;

// --- passkeys ---

/** WebAuthn's own JSON formats: the browser and the passkey library own them. */
const WebAuthnJsonSchema = z.record(z.unknown());

export const PasskeyOptionsResponseSchema = responseWithData(
  z.object({ challengeId: z.string(), options: WebAuthnJsonSchema }),
);
export type PasskeyOptionsResponse = z.infer<
  typeof PasskeyOptionsResponseSchema
>;

const InviteTokenSchema = z.string().min(1).max(128);

export const InviteRequestSchema = z
  .object({ invite: InviteTokenSchema })
  .strict();
export type InviteRequest = z.infer<typeof InviteRequestSchema>;

export const RegisterPasskeyRequestSchema = z
  .object({
    invite: InviteTokenSchema,
    challengeId: z.string().max(128),
    credential: WebAuthnJsonSchema,
  })
  .strict();
export type RegisterPasskeyRequest = z.infer<
  typeof RegisterPasskeyRequestSchema
>;

export const PasskeyLoginRequestSchema = z
  .object({
    challengeId: z.string().max(128),
    credential: WebAuthnJsonSchema,
  })
  .strict();
export type PasskeyLoginRequest = z.infer<typeof PasskeyLoginRequestSchema>;

export const AdminSessionResponseSchema = responseWithData(
  z.object({
    session: z.string(),
    expiresAt: TimestampSchema,
  }),
);
export type AdminSessionResponse = z.infer<typeof AdminSessionResponseSchema>;

export const GetMeResponseSchema = responseWithData(
  AdminAccountSchema.pick({ _id: true, name: true, level: true }),
);
export type GetMeResponse = z.infer<typeof GetMeResponseSchema>;

// --- access ---

export const GetAdminsResponseSchema = responseWithData(
  z.array(AdminAccountSchema),
);
export type GetAdminsResponse = z.infer<typeof GetAdminsResponseSchema>;

export const AddAdminRequestSchema = z
  .object({ name: AdminAccountNameSchema, level: AdminLevelSchema })
  .strict();
export type AddAdminRequest = z.infer<typeof AddAdminRequestSchema>;

export const InviteResponseSchema = responseWithData(
  z.object({ invite: z.string(), expiresAt: TimestampSchema }),
);
export type InviteResponse = z.infer<typeof InviteResponseSchema>;

export const SetAdminLevelRequestSchema = z
  .object({ level: AdminLevelSchema })
  .strict();
export type SetAdminLevelRequest = z.infer<typeof SetAdminLevelRequestSchema>;

// --- users ---

const UserSummarySchema = UserSchema.pick({
  uid: true,
  banned: true,
  discordId: true,
  discordAvatar: true,
  addedAt: true,
}).extend({ name: z.string() });
export type AdminUserSummary = z.infer<typeof UserSummarySchema>;

export const FindUsersResponseSchema = responseWithData(
  z.array(UserSummarySchema),
);
export type FindUsersResponse = z.infer<typeof FindUsersResponseSchema>;

export const FindUsersQuerySchema = z
  .object({
    value: z.string().trim().min(1).max(128),
    /** also finds a part of the name or email, but not of an id */
    partial: z.boolean().default(false),
  })
  .strict();
export type FindUsersQuery = z.infer<typeof FindUsersQuerySchema>;

export const FindUsersByEmailRequestSchema = FindUsersQuerySchema.extend({
  // the longest email there can be
  value: z.string().trim().min(1).max(320),
});
export type FindUsersByEmailRequest = z.infer<
  typeof FindUsersByEmailRequestSchema
>;

export const AdminUserSchema = UserSummarySchema.merge(
  UserSchema.pick({
    startedTests: true,
    completedTests: true,
    timeTyping: true,
    streak: true,
    xp: true,
    lbOptOut: true,
    verified: true,
    needsToChangeName: true,
    inventory: true,
    premium: true,
  }),
).extend({
  // stored values, which can predate today's rules
  personalBests: PersonalBestsSchema,
  profile: z.object({
    bio: z.string().optional(),
    keyboard: z.string().optional(),
    github: z.string().optional(),
    twitter: z.string().optional(),
    website: z.string().optional(),
  }),
  /** only for owners */
  email: z.string().optional(),
  canReport: z.boolean(),
  note: z.string(),
  nameHistory: z.array(z.string()),
  eventLogs: z.array(
    z.object({
      slot: SavedEventLogSlotSchema,
      resultId: IdSchema,
      wpm: z.number(),
    }),
  ),
});
export type AdminUser = z.infer<typeof AdminUserSchema>;

export const GetAdminUserResponseSchema = responseWithData(AdminUserSchema);
export type GetAdminUserResponse = z.infer<typeof GetAdminUserResponseSchema>;

export const GetUserLoginResponseSchema = responseWithData(
  z.object({
    /** emails are replaced for everyone but owners */
    email: z.string(),
    /** null if the user is missing from the login provider */
    login: z
      .object({
        email: z.string().optional(),
        emailVerified: z.boolean(),
        disabled: z.boolean(),
        createdAt: TimestampSchema.optional(),
        lastLoginAt: TimestampSchema.optional(),
        methods: z.array(
          z.object({ id: z.string(), email: z.string().optional() }),
        ),
      })
      .nullable(),
  }),
);
export type GetUserLoginResponse = z.infer<typeof GetUserLoginResponseSchema>;

export const GetUserConfigResponseSchema =
  responseWithNullableData(PartialConfigSchema);
export type GetUserConfigResponse = z.infer<typeof GetUserConfigResponseSchema>;

export const LogEntrySchema = z.object({
  _id: IdSchema,
  timestamp: TimestampSchema,
  event: z.string(),
  message: z.string().or(z.record(z.unknown())),
  important: z.boolean().optional(),
});
export type AdminLogEntry = z.infer<typeof LogEntrySchema>;

export const GetUserLogsQuerySchema = z
  .object({
    offset: OffsetSchema,
    /** only logs close to this time */
    around: TimestampSchema.optional(),
  })
  .strict();
export type GetUserLogsQuery = z.infer<typeof GetUserLogsQuerySchema>;

export const GetUserLogsResponseSchema = responseWithData(
  z.array(LogEntrySchema),
);
export type GetUserLogsResponse = z.infer<typeof GetUserLogsResponseSchema>;

export const SetBannedRequestSchema = z
  .object({ banned: z.boolean() })
  .strict();
export type SetBannedRequest = z.infer<typeof SetBannedRequestSchema>;

export const SetCanReportRequestSchema = z
  .object({ canReport: z.boolean() })
  .strict();
export type SetCanReportRequest = z.infer<typeof SetCanReportRequestSchema>;

export const SetNoteRequestSchema = z
  .object({ note: z.string().max(5000) })
  .strict();
export type SetNoteRequest = z.infer<typeof SetNoteRequestSchema>;

export const ResetNameResponseSchema = responseWithData(
  z.object({ name: z.string() }),
);
export type ResetNameResponse = z.infer<typeof ResetNameResponseSchema>;

export const SendMailRequestSchema = z
  .object({
    subject: z.string().trim().min(1).max(200),
    body: z.string().trim().min(1).max(5000),
  })
  .strict();
export type SendMailRequest = z.infer<typeof SendMailRequestSchema>;

export const SendRewardsRequestSchema = SendMailRequestSchema.extend({
  rewards: z
    .array(AllRewardsSchema)
    .min(1)
    .max(20)
    .refine(
      (rewards) => rewards.every((it) => it.type !== "xp" || it.item > 0),
      "XP has to be more than 0",
    ),
}).strict();
export type SendRewardsRequest = z.infer<typeof SendRewardsRequestSchema>;

export const SetEmailRequestSchema = z
  .object({ email: UserEmailSchema })
  .strict();
export type SetEmailRequest = z.infer<typeof SetEmailRequestSchema>;

export const DeletePersonalBestRequestSchema = z
  .object({
    mode: ModeSchema,
    mode2: Mode2Schema,
    wpm: z.number(),
    timestamp: z.number(),
  })
  .strict();
export type DeletePersonalBestRequest = z.infer<
  typeof DeletePersonalBestRequestSchema
>;

export const DeleteUserRequestSchema = z
  .object({ confirmName: z.string() })
  .strict();
export type AdminDeleteUserRequest = z.infer<typeof DeleteUserRequestSchema>;

// --- results ---

export const GetUserResultsQuerySchema = z
  .object({
    offset: OffsetSchema,
    limit: z.number().int().min(1).max(1000).default(100),
  })
  .strict();
export type GetUserResultsQuery = z.infer<typeof GetUserResultsQuerySchema>;

export const GetUserResultsResponseSchema = responseWithData(
  z.array(ResultMinifiedSchema),
);
export type GetUserResultsResponse = z.infer<
  typeof GetUserResultsResponseSchema
>;

const ValueRangeSchema = z.object({
  median: z.number(),
  max: z.number(),
});

export const InspectResultResponseSchema = responseWithData(
  z.object({
    userName: z.string(),
    result: ResultSchema.omit({ name: true }),
    /** the user's other results in the same mode, null without any */
    typical: z
      .object({
        count: z.number().int().positive(),
        wpm: ValueRangeSchema,
        acc: ValueRangeSchema,
        consistency: ValueRangeSchema,
        keyConsistency: ValueRangeSchema,
      })
      .nullable(),
    /** only saved for a user's fastest result in the configured modes */
    eventLog: z
      .object({
        slot: SavedEventLogSlotSchema,
        data: CompressedEventLogSchema,
      })
      .nullable(),
  }),
);
export type InspectResultResponse = z.infer<typeof InspectResultResponseSchema>;

// --- reports ---

export const AdminReportSchema = z.object({
  id: z.string(),
  type: z.enum(["quote", "user"]),
  timestamp: TimestampSchema,
  uid: z.string(),
  contentId: z.string(),
  reason: z.string(),
  comment: z.string(),
});
export type AdminReport = z.infer<typeof AdminReportSchema>;

export const ReportGroupSchema = z.object({
  type: AdminReportSchema.shape.type,
  contentId: z.string(),
  /** the reported user */
  userName: z.string().optional(),
  /** of the reported quote */
  rating: z.object({ average: z.number(), ratings: z.number() }).optional(),
  reports: z.array(AdminReportSchema),
});
export type ReportGroup = z.infer<typeof ReportGroupSchema>;

export const GetReportsResponseSchema = responseWithData(
  z.array(ReportGroupSchema),
);
export type GetReportsResponse = z.infer<typeof GetReportsResponseSchema>;

const ReportIdsSchema = z.array(z.string().max(128)).min(1).max(1000);

export const HandleReportsRequestSchema = z
  .object({
    reportIds: ReportIdsSchema,
    accept: z.boolean(),
    /** told to the reporters of a denied report */
    reason: z.string().trim().max(500).optional(),
  })
  .strict();
export type HandleReportsRequest = z.infer<typeof HandleReportsRequestSchema>;

export const DeleteReportsRequestSchema = z
  .object({ reportIds: ReportIdsSchema })
  .strict();
export type DeleteReportsRequest = z.infer<typeof DeleteReportsRequestSchema>;

// --- psas, links, errors, audit ---

export const AddPsaRequestSchema = PSASchema.pick({
  message: true,
  sticky: true,
})
  .extend({
    message: z.string().trim().min(1).max(1000),
    level: z.union([z.literal(-1), z.literal(0), z.literal(1)]),
  })
  .strict();
export type AddPsaRequest = z.infer<typeof AddPsaRequestSchema>;

export const ShortLinkSchema = z.object({
  path: z.string(),
  target: z.string(),
  serverSide: z.boolean().optional(),
  created: TimestampSchema.optional(),
  lastClick: TimestampSchema.optional(),
  totalClicks: z.number().int().nonnegative().optional(),
});
export type ShortLink = z.infer<typeof ShortLinkSchema>;

export const GetLinksResponseSchema = responseWithData(
  z.array(ShortLinkSchema),
);
export type GetLinksResponse = z.infer<typeof GetLinksResponseSchema>;

const HttpUrlSchema = z
  .string()
  .url()
  .max(2000)
  .regex(/^https?:\/\//, "Has to start with http:// or https://");

const LinkPathSchema = z
  .string()
  .min(1)
  .max(100)
  .regex(/^[a-zA-Z0-9_]+$/, "Only letters, numbers and underscores allowed");

export const AddLinkRequestSchema = z
  .object({
    path: LinkPathSchema,
    target: HttpUrlSchema,
    serverSide: z.boolean(),
  })
  .strict();
export type AddLinkRequest = z.infer<typeof AddLinkRequestSchema>;

const LinkParamsSchema = z.object({ path: LinkPathSchema });
export type LinkParams = z.infer<typeof LinkParamsSchema>;

/** A link to something admins use, like the monitoring. */
export const AdminToolSchema = z.object({
  _id: IdSchema,
  name: z.string().trim().min(1).max(32),
  url: HttpUrlSchema,
});
export type AdminTool = z.infer<typeof AdminToolSchema>;

export const GetToolsResponseSchema = responseWithData(
  z.array(AdminToolSchema),
);
export type GetToolsResponse = z.infer<typeof GetToolsResponseSchema>;

export const AddToolRequestSchema = AdminToolSchema.omit({
  _id: true,
}).strict();
export type AddToolRequest = z.infer<typeof AddToolRequestSchema>;

export const JobStatusSchema = z.object({
  name: z.string(),
  /** both missing if it didn't run since runs are recorded */
  lastSuccess: TimestampSchema.optional(),
  lastFailure: TimestampSchema.optional(),
  /** should have run again by now */
  isOverdue: z.boolean(),
});
export type JobStatus = z.infer<typeof JobStatusSchema>;

export const GetSystemResponseSchema = responseWithData(
  z.object({
    api: z.object({ version: z.string(), startedAt: TimestampSchema }),
    /** null if the site couldn't be reached */
    site: z
      .object({ version: z.string(), deployedAt: TimestampSchema.optional() })
      .nullable(),
    jobs: z.array(JobStatusSchema),
  }),
);
export type GetSystemResponse = z.infer<typeof GetSystemResponseSchema>;

/** What the panel can deploy. */
export const DeployTargetSchema = z.enum([
  "backend",
  "frontend",
  "admin-panel",
  "tribe",
]);
export type DeployTarget = z.infer<typeof DeployTargetSchema>;

const CommitHashSchema = z.string().regex(/^[0-9a-f]{40}$/);

export const DeployCommitSchema = z.object({
  hash: z.string(),
  title: z.string(),
  author: z.string(),
  timestamp: TimestampSchema,
});
export type DeployCommit = z.infer<typeof DeployCommitSchema>;

export const DeploySchema = z.object({
  id: z.number(),
  target: DeployTargetSchema,
  commit: z.string(),
  status: z.enum(["running", "succeeded", "failed"]),
  startedAt: TimestampSchema,
  finishedAt: TimestampSchema.optional(),
  /** of the run on GitHub */
  url: z.string().url(),
});
export type Deploy = z.infer<typeof DeploySchema>;

export const DeployPreviewSchema = z.object({
  target: DeployTargetSchema,
  /** missing if it's not known */
  live: z.string().optional(),
  latest: DeployCommitSchema,
  /** What would go live, newest first. Null if it's not known. */
  changes: z
    .object({
      count: z.number().int().nonnegative(),
      commits: z.array(DeployCommitSchema),
    })
    .nullable(),
});
export type DeployPreview = z.infer<typeof DeployPreviewSchema>;

/** Null if the server has no token for GitHub. */
export const GetDeploysResponseSchema = responseWithNullableData(
  z.object({
    deploys: z.array(DeploySchema),
    previews: z.array(DeployPreviewSchema),
  }),
);
export type GetDeploysResponse = z.infer<typeof GetDeploysResponseSchema>;

export const DeployOptionsRequestSchema = z
  .object({ target: DeployTargetSchema, commit: CommitHashSchema })
  .strict();
export type DeployOptionsRequest = z.infer<typeof DeployOptionsRequestSchema>;

export const DeployRequestSchema = DeployOptionsRequestSchema.merge(
  PasskeyLoginRequestSchema,
).strict();
export type DeployRequest = z.infer<typeof DeployRequestSchema>;

export const ServerErrorSchema = z.object({
  _id: z.string(),
  timestamp: TimestampSchema,
  status: z.number(),
  uid: z.string().optional(),
  message: z.string(),
  stack: z.string().optional(),
  endpoint: z.string().optional(),
  method: z.string().optional(),
});
export type ServerError = z.infer<typeof ServerErrorSchema>;

export const GetErrorsResponseSchema = responseWithData(
  z.array(ServerErrorSchema),
);
export type GetErrorsResponse = z.infer<typeof GetErrorsResponseSchema>;

const AuditChangeSchema = z.object({
  field: z.string(),
  /** missing if it didn't exist */
  from: z.unknown().optional(),
  to: z.unknown().optional(),
});
export type AuditChange = z.infer<typeof AuditChangeSchema>;

export const AuditEntrySchema = z.object({
  _id: IdSchema,
  timestamp: TimestampSchema,
  /** who did it: a panel admin, or a uid from the older admin endpoints */
  actor: z.string(),
  action: z.string(),
  success: z.boolean(),
  target: z.array(z.string()),
  /** the target user's name, if the target is one user that still exists */
  targetName: z.string().optional(),
  changes: z.array(AuditChangeSchema),
});
export type AuditEntry = z.infer<typeof AuditEntrySchema>;

export const GetAuditLogResponseSchema = responseWithData(
  z.array(AuditEntrySchema),
);
export type GetAuditLogResponse = z.infer<typeof GetAuditLogResponseSchema>;

const c = initContract();

/** Endpoints to sign in with: no session yet. */
const signIn = meta({
  authenticationOptions: { isPublic: true },
  rateLimit: "adminPanelLogin",
});
const moderator = meta({ requireAdminLevel: "moderator" });
const admin = meta({ requireAdminLevel: "admin" });
const owner = meta({ requireAdminLevel: "owner" });

/**
 * The admin panel's API. Everything except signing in needs a panel session,
 * and each endpoint declares the lowest level that can use it: the server
 * enforces it, and the panel reads it to decide what to show.
 */
export const adminContract = c.router(
  {
    getLoginOptions: {
      summary: "start passkey login",
      method: "POST",
      path: "/login/options",
      body: c.noBody(),
      responses: { 200: PasskeyOptionsResponseSchema },
      metadata: signIn,
    },
    login: {
      summary: "finish passkey login",
      method: "POST",
      path: "/login",
      body: PasskeyLoginRequestSchema,
      responses: { 200: AdminSessionResponseSchema },
      metadata: signIn,
    },
    getRegistrationOptions: {
      summary: "start passkey creation with an invite",
      method: "POST",
      path: "/register/options",
      body: InviteRequestSchema,
      responses: { 200: PasskeyOptionsResponseSchema },
      metadata: signIn,
    },
    register: {
      summary: "finish passkey creation with an invite",
      method: "POST",
      path: "/register",
      body: RegisterPasskeyRequestSchema,
      responses: { 200: AdminSessionResponseSchema },
      metadata: signIn,
    },
    getMe: {
      summary: "get who is signed in",
      method: "GET",
      path: "/me",
      responses: { 200: GetMeResponseSchema },
      metadata: moderator,
    },
    logout: {
      summary: "sign out",
      method: "POST",
      path: "/logout",
      body: c.noBody(),
      responses: { 200: MonkeyResponseSchema },
      metadata: moderator,
    },

    getAdmins: {
      summary: "get everyone with access",
      method: "GET",
      path: "/admins",
      responses: { 200: GetAdminsResponseSchema },
      metadata: owner,
    },
    addAdmin: {
      summary: "give someone access",
      description: "Returns a one-time invite to create a passkey with",
      method: "POST",
      path: "/admins",
      body: AddAdminRequestSchema,
      responses: { 200: InviteResponseSchema },
      metadata: owner,
    },
    createInvite: {
      summary: "invite someone with access to add a passkey",
      method: "POST",
      path: "/admins/:id/invite",
      pathParams: IdParamsSchema,
      body: c.noBody(),
      responses: { 200: InviteResponseSchema },
      metadata: owner,
    },
    setAdminLevel: {
      summary: "change someone's level",
      method: "PATCH",
      path: "/admins/:id",
      pathParams: IdParamsSchema,
      body: SetAdminLevelRequestSchema,
      responses: { 200: MonkeyResponseSchema },
      metadata: owner,
    },
    removeAdmin: {
      summary: "remove someone's access",
      method: "DELETE",
      path: "/admins/:id",
      pathParams: IdParamsSchema,
      body: c.noBody(),
      responses: { 200: MonkeyResponseSchema },
      metadata: owner,
    },
    removePasskey: {
      summary: "remove one of someone's passkeys",
      description: "Also signs them out everywhere",
      method: "DELETE",
      path: "/admins/:id/passkeys/:credentialId",
      pathParams: PasskeyParamsSchema,
      body: c.noBody(),
      responses: { 200: MonkeyResponseSchema },
      metadata: owner,
    },
    lockAdmins: {
      summary: "lock everyone else out",
      description:
        "Signs out everybody, including the caller, cancels all invites, and only lets the caller sign in until the others are unlocked",
      method: "POST",
      path: "/admins/lock",
      body: c.noBody(),
      responses: { 200: MonkeyResponseSchema },
      metadata: owner,
    },
    unlockAdmin: {
      summary: "let someone who is locked out sign in again",
      method: "POST",
      path: "/admins/:id/unlock",
      pathParams: IdParamsSchema,
      body: c.noBody(),
      responses: { 200: MonkeyResponseSchema },
      metadata: owner,
    },

    findUsers: {
      summary: "find users by name, discord id or uid",
      method: "GET",
      path: "/users",
      query: FindUsersQuerySchema,
      responses: { 200: FindUsersResponseSchema },
      metadata: moderator,
    },
    findUsersByEmail: {
      summary: "find users by email",
      // emails don't belong in a url
      method: "POST",
      path: "/users/find-by-email",
      body: FindUsersByEmailRequestSchema,
      responses: { 200: FindUsersResponseSchema },
      metadata: owner,
    },
    getUser: {
      summary: "get a user",
      method: "GET",
      path: "/users/:uid",
      pathParams: UidParamsSchema,
      responses: { 200: GetAdminUserResponseSchema },
      metadata: moderator,
    },
    getUserLogin: {
      summary: "get a user's login methods",
      method: "GET",
      path: "/users/:uid/login",
      pathParams: UidParamsSchema,
      responses: { 200: GetUserLoginResponseSchema },
      metadata: admin,
    },
    getUserConfig: {
      summary: "get a user's config",
      method: "GET",
      path: "/users/:uid/config",
      pathParams: UidParamsSchema,
      responses: { 200: GetUserConfigResponseSchema },
      metadata: admin,
    },
    getUserLogs: {
      summary: "get a user's logs",
      method: "GET",
      path: "/users/:uid/logs",
      pathParams: UidParamsSchema,
      query: GetUserLogsQuerySchema,
      responses: { 200: GetUserLogsResponseSchema },
      metadata: admin,
    },
    setBanned: {
      summary: "ban or unban a user",
      method: "PUT",
      path: "/users/:uid/banned",
      pathParams: UidParamsSchema,
      body: SetBannedRequestSchema,
      responses: { 200: MonkeyResponseSchema },
      metadata: moderator,
    },
    setCanReport: {
      summary: "allow or block a user from reporting",
      method: "PUT",
      path: "/users/:uid/can-report",
      pathParams: UidParamsSchema,
      body: SetCanReportRequestSchema,
      responses: { 200: MonkeyResponseSchema },
      metadata: moderator,
    },
    setNote: {
      summary: "edit the note on a user",
      method: "PUT",
      path: "/users/:uid/note",
      pathParams: UidParamsSchema,
      body: SetNoteRequestSchema,
      responses: { 200: MonkeyResponseSchema },
      metadata: moderator,
    },
    resetName: {
      summary: "replace an inappropriate name",
      description: "Sets a random name, which the user is asked to change",
      method: "POST",
      path: "/users/:uid/reset-name",
      pathParams: UidParamsSchema,
      body: c.noBody(),
      responses: { 200: ResetNameResponseSchema },
      metadata: moderator,
    },
    sendMail: {
      summary: "send a message to a user's inbox",
      method: "POST",
      path: "/users/:uid/mail",
      pathParams: UidParamsSchema,
      body: SendMailRequestSchema,
      responses: { 200: MonkeyResponseSchema },
      metadata: moderator,
    },
    sendRewards: {
      summary: "send a message with xp or badges",
      method: "POST",
      path: "/users/:uid/rewards",
      pathParams: UidParamsSchema,
      body: SendRewardsRequestSchema,
      responses: { 200: MonkeyResponseSchema },
      metadata: owner,
    },
    deletePersonalBest: {
      summary: "delete a personal best",
      method: "POST",
      path: "/users/:uid/delete-personal-best",
      pathParams: UidParamsSchema,
      body: DeletePersonalBestRequestSchema,
      responses: { 200: MonkeyResponseSchema },
      metadata: admin,
    },
    setEmail: {
      summary: "change a user's email",
      method: "PUT",
      path: "/users/:uid/email",
      pathParams: UidParamsSchema,
      body: SetEmailRequestSchema,
      responses: { 200: MonkeyResponseSchema },
      metadata: owner,
    },
    sendPasswordReset: {
      summary: "send a user a password reset email",
      method: "POST",
      path: "/users/:uid/password-reset",
      pathParams: UidParamsSchema,
      body: c.noBody(),
      responses: { 200: MonkeyResponseSchema },
      metadata: owner,
    },
    addPassword: {
      summary: "add password login",
      description:
        "Sets a random password nobody gets to see and sends a password reset email",
      method: "POST",
      path: "/users/:uid/add-password",
      pathParams: UidParamsSchema,
      body: c.noBody(),
      responses: { 200: MonkeyResponseSchema },
      metadata: owner,
    },
    removeGoogleLogin: {
      summary: "remove google login",
      method: "POST",
      path: "/users/:uid/remove-google",
      pathParams: UidParamsSchema,
      body: c.noBody(),
      responses: { 200: MonkeyResponseSchema },
      metadata: owner,
    },
    signOutUser: {
      summary: "sign a user out everywhere",
      method: "POST",
      path: "/users/:uid/sign-out",
      pathParams: UidParamsSchema,
      body: c.noBody(),
      responses: { 200: MonkeyResponseSchema },
      metadata: owner,
    },
    resetUserConfig: {
      summary: "reset a user's config to the defaults",
      method: "POST",
      path: "/users/:uid/reset-config",
      pathParams: UidParamsSchema,
      body: c.noBody(),
      responses: { 200: MonkeyResponseSchema },
      metadata: owner,
    },
    clearStreakHourOffset: {
      summary: "clear a user's streak hour offset",
      method: "POST",
      path: "/users/:uid/clear-streak-offset",
      pathParams: UidParamsSchema,
      body: c.noBody(),
      responses: { 200: MonkeyResponseSchema },
      metadata: owner,
    },
    deleteUser: {
      summary: "delete a user and all their data",
      method: "POST",
      path: "/users/:uid/delete",
      pathParams: UidParamsSchema,
      body: DeleteUserRequestSchema,
      responses: { 200: MonkeyResponseSchema },
      metadata: owner,
    },

    getUserResults: {
      summary: "get a user's results",
      method: "GET",
      path: "/users/:uid/results",
      pathParams: UidParamsSchema,
      query: GetUserResultsQuerySchema,
      responses: { 200: GetUserResultsResponseSchema },
      metadata: moderator,
    },
    inspectResult: {
      summary: "get a result with its event log and the user's usual typing",
      method: "GET",
      path: "/users/:uid/results/:resultId",
      pathParams: ResultParamsSchema,
      responses: {
        200: InspectResultResponseSchema,
        404: MonkeyClientError.describe("Result not found"),
      },
      metadata: moderator,
    },
    deleteResult: {
      summary: "delete a result",
      method: "DELETE",
      path: "/users/:uid/results/:resultId",
      pathParams: ResultParamsSchema,
      body: c.noBody(),
      responses: { 200: MonkeyResponseSchema },
      metadata: admin,
    },

    getReports: {
      summary: "get open reports, grouped by what was reported",
      method: "GET",
      path: "/reports",
      responses: { 200: GetReportsResponseSchema },
      metadata: moderator,
    },
    handleReports: {
      summary: "approve or deny reports",
      description: "Removes the reports and tells the reporters",
      method: "POST",
      path: "/reports/handle",
      body: HandleReportsRequestSchema,
      responses: { 200: MonkeyResponseSchema },
      metadata: moderator,
    },
    deleteReports: {
      summary: "delete reports without telling the reporters",
      method: "POST",
      path: "/reports/delete",
      body: DeleteReportsRequestSchema,
      responses: { 200: MonkeyResponseSchema },
      metadata: moderator,
    },

    addPsa: {
      summary: "add a psa",
      method: "POST",
      path: "/psas",
      body: AddPsaRequestSchema,
      responses: { 200: MonkeyResponseSchema },
      metadata: admin,
    },
    deletePsa: {
      summary: "delete a psa",
      method: "DELETE",
      path: "/psas/:id",
      pathParams: IdParamsSchema,
      body: c.noBody(),
      responses: { 200: MonkeyResponseSchema },
      metadata: admin,
    },
    getLinks: {
      summary: "get short links",
      method: "GET",
      path: "/links",
      responses: { 200: GetLinksResponseSchema },
      metadata: admin,
    },
    addLink: {
      summary: "add a short link",
      method: "POST",
      path: "/links",
      body: AddLinkRequestSchema,
      responses: { 200: MonkeyResponseSchema },
      metadata: admin,
    },
    deleteLink: {
      summary: "delete a short link",
      method: "DELETE",
      path: "/links/:path",
      pathParams: LinkParamsSchema,
      body: c.noBody(),
      responses: { 200: MonkeyResponseSchema },
      metadata: admin,
    },
    getSystem: {
      summary: "get the live versions and when background jobs ran",
      method: "GET",
      path: "/system",
      responses: { 200: GetSystemResponseSchema },
      metadata: admin,
    },
    getTools: {
      summary: "get the links on the homepage",
      method: "GET",
      path: "/tools",
      responses: { 200: GetToolsResponseSchema },
      metadata: admin,
    },
    addTool: {
      summary: "add a link to the homepage",
      method: "POST",
      path: "/tools",
      body: AddToolRequestSchema,
      responses: { 200: MonkeyResponseSchema },
      metadata: owner,
    },
    deleteTool: {
      summary: "delete a link from the homepage",
      method: "DELETE",
      path: "/tools/:id",
      pathParams: IdParamsSchema,
      body: c.noBody(),
      responses: { 200: MonkeyResponseSchema },
      metadata: owner,
    },
    getDeploys: {
      summary: "get deploys and what could be deployed",
      method: "GET",
      path: "/deploys",
      responses: { 200: GetDeploysResponseSchema },
      metadata: owner,
    },
    getDeployOptions: {
      summary: "start to confirm a hotfix with a passkey",
      method: "POST",
      path: "/deploys/options",
      body: DeployOptionsRequestSchema,
      responses: { 200: PasskeyOptionsResponseSchema },
      metadata: owner,
    },
    deploy: {
      summary: "deploy a hotfix",
      description:
        "Deploys the latest master, without a new version or changelog. Only with a passkey's answer to the deploy options",
      method: "POST",
      path: "/deploys",
      body: DeployRequestSchema,
      responses: { 200: MonkeyResponseSchema },
      metadata: owner,
    },
    getErrors: {
      summary: "get server errors",
      method: "GET",
      path: "/errors",
      query: PageQuerySchema,
      responses: { 200: GetErrorsResponseSchema },
      metadata: admin,
    },

    getConfiguration: {
      summary: "get the live configuration",
      method: "GET",
      path: "/configuration",
      responses: { 200: GetConfigurationResponseSchema },
      metadata: admin,
    },
    getConfigurationSchema: {
      summary: "get the configuration's form",
      method: "GET",
      path: "/configuration/schema",
      responses: { 200: ConfigurationSchemaResponseSchema },
      metadata: admin,
    },
    updateConfiguration: {
      summary: "change the live configuration",
      method: "PATCH",
      path: "/configuration",
      body: PatchConfigurationRequestSchema,
      responses: { 200: MonkeyResponseSchema },
      metadata: owner,
    },
    getAuditLog: {
      summary: "get what everyone did in the panel",
      method: "GET",
      path: "/audit-log",
      query: PageQuerySchema,
      responses: { 200: GetAuditLogResponseSchema },
      metadata: owner,
    },
  },
  {
    pathPrefix: "/admin",
    strictStatusCodes: true,
    metadata: meta({
      openApiTags: "admin",
      rateLimit: "adminPanelLimit",
    }),
    commonResponses: CommonResponses,
  },
);
