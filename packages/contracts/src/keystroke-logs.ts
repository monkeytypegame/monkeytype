import { initContract } from "@ts-rest/core";
import { z } from "zod";
import {
  CommonResponses,
  meta,
  responseWithData,
  responseWithNullableData,
} from "./util/api";

export const KEYSTROKE_LOG_ULID_REGEX = /^[0-9A-HJKMNP-TV-Z]{26}$/;
export const KEYSTROKE_LOG_MONTH_REGEX = /^\d{4}-(0[1-9]|1[0-2])$/;
export const MAX_KEYSTROKE_LOG_GOALS = 50;

export const KeystrokeLogBatchMetaSchema = z.object({
  batchId: z.string().regex(KEYSTROKE_LOG_ULID_REGEX),
  month: z.string().regex(KEYSTROKE_LOG_MONTH_REGEX),
  size: z.number().int().nonnegative(),
  uploadedAt: z.number().int().nonnegative(),
});
export type KeystrokeLogBatchMeta = z.infer<typeof KeystrokeLogBatchMetaSchema>;

export const ListKeystrokeLogBatchesQuerySchema = z.object({
  cursor: z.string().min(1).optional(),
  limit: z.coerce.number().int().min(1).max(1000).optional(),
});
export type ListKeystrokeLogBatchesQuery = z.infer<
  typeof ListKeystrokeLogBatchesQuerySchema
>;

export const ListKeystrokeLogBatchesDataSchema = z.object({
  batches: z.array(KeystrokeLogBatchMetaSchema),
  cursor: z.string().optional(),
});
export type ListKeystrokeLogBatchesData = z.infer<
  typeof ListKeystrokeLogBatchesDataSchema
>;

export const ListKeystrokeLogBatchesResponseSchema = responseWithData(
  ListKeystrokeLogBatchesDataSchema,
);
export type ListKeystrokeLogBatchesResponse = z.infer<
  typeof ListKeystrokeLogBatchesResponseSchema
>;

export const UploadKeystrokeLogBatchDataSchema = z.object({
  batchId: z.string().regex(KEYSTROKE_LOG_ULID_REGEX),
  month: z.string().regex(KEYSTROKE_LOG_MONTH_REGEX),
  logCount: z.number().int().positive(),
  size: z.number().int().nonnegative(),
  uploadedAt: z.number().int().nonnegative(),
});
export type UploadKeystrokeLogBatchData = z.infer<
  typeof UploadKeystrokeLogBatchDataSchema
>;

export const UploadKeystrokeLogBatchResponseSchema = responseWithData(
  UploadKeystrokeLogBatchDataSchema,
);
export type UploadKeystrokeLogBatchResponse = z.infer<
  typeof UploadKeystrokeLogBatchResponseSchema
>;

export const DeleteKeystrokeLogsDataSchema = z.object({
  deletedCount: z.number().int().nonnegative(),
});
export type DeleteKeystrokeLogsData = z.infer<
  typeof DeleteKeystrokeLogsDataSchema
>;

export const DeleteKeystrokeLogsResponseSchema = responseWithData(
  DeleteKeystrokeLogsDataSchema,
);
export type DeleteKeystrokeLogsResponse = z.infer<
  typeof DeleteKeystrokeLogsResponseSchema
>;

export const SyncedGoalSchema = z.object({
  id: z.string().min(1).max(128).optional(),
  label: z.string().min(1).max(200).optional(),
  mode: z.string().min(1).max(64),
  mode2: z.union([z.string().min(1).max(64), z.number().finite()]),
  language: z.string().min(1).max(128),
  wordlistHash: z.string().min(1).max(128).optional(),
  punctuation: z.boolean().optional(),
  numbers: z.boolean().optional(),
  layout: z.string().min(1).max(64).optional(),
  targetWpm: z.number().finite().positive().max(1000).optional(),
  kind: z.enum(["peak", "sustained"]),
  createdAt: z.number().finite().nonnegative().optional(),
});
export type SyncedGoal = z.infer<typeof SyncedGoalSchema>;

export const KeystrokeLogGoalsPayloadSchema = z.object({
  updatedAt: z.number().finite().nonnegative(),
  activeGoalId: z.string().min(1).max(128).nullable().optional(),
  goals: z.array(SyncedGoalSchema).max(MAX_KEYSTROKE_LOG_GOALS),
});
export type KeystrokeLogGoalsPayload = z.infer<
  typeof KeystrokeLogGoalsPayloadSchema
>;

export const GetKeystrokeLogGoalsResponseSchema = responseWithNullableData(
  KeystrokeLogGoalsPayloadSchema,
);
export type GetKeystrokeLogGoalsResponse = z.infer<
  typeof GetKeystrokeLogGoalsResponseSchema
>;

export const PutKeystrokeLogGoalsResponseSchema = responseWithData(
  KeystrokeLogGoalsPayloadSchema,
);
export type PutKeystrokeLogGoalsResponse = z.infer<
  typeof PutKeystrokeLogGoalsResponseSchema
>;

const c = initContract();

export const keystrokeLogsContract = c.router(
  {
    listBatches: {
      summary: "list keystroke log batches",
      description:
        "List uploaded keystroke log batches for the authenticated user.",
      method: "GET",
      path: "/batches",
      query: ListKeystrokeLogBatchesQuerySchema,
      responses: {
        200: ListKeystrokeLogBatchesResponseSchema,
      },
      metadata: meta({
        rateLimit: "keystrokeLogsBatchesList",
      }),
    },
    deleteAll: {
      summary: "delete cloud keystroke logs",
      description:
        "Delete all cloud keystroke log batches and synced goals for the authenticated user.",
      method: "DELETE",
      path: "",
      body: c.noBody(),
      responses: {
        200: DeleteKeystrokeLogsResponseSchema,
      },
      metadata: meta({
        rateLimit: "keystrokeLogsDelete",
      }),
    },
    getGoals: {
      summary: "get synced analysis goals",
      description: "Get synced analysis goals for the authenticated user.",
      method: "GET",
      path: "/goals",
      responses: {
        200: GetKeystrokeLogGoalsResponseSchema,
      },
      metadata: meta({
        rateLimit: "keystrokeLogsGoalsGet",
      }),
    },
    putGoals: {
      summary: "save synced analysis goals",
      description: "Save synced analysis goals for the authenticated user.",
      method: "PUT",
      path: "/goals",
      body: KeystrokeLogGoalsPayloadSchema,
      responses: {
        200: PutKeystrokeLogGoalsResponseSchema,
      },
      metadata: meta({
        rateLimit: "keystrokeLogsGoalsPut",
      }),
    },
  },
  {
    pathPrefix: "/keystroke-logs",
    strictStatusCodes: true,
    metadata: meta({
      openApiTags: "keystrokeLogs",
    }),
    commonResponses: CommonResponses,
  },
);
