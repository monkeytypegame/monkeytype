import { initContract } from "@ts-rest/core";
import { z } from "zod";
import { CompressedEventLogSchema } from "@monkeytype/schemas/event-log";
import {
  CommonResponses,
  meta,
  MonkeyClientError,
  responseWithData,
} from "./util/api";
import {
  CompletedEventSchema,
  PostResultResponseSchema,
  ResultMinifiedSchema,
  ResultSchema,
} from "@monkeytype/schemas/results";
import { IdSchema } from "@monkeytype/schemas/util";

export const GetResultsQuerySchema = z.object({
  onOrAfterTimestamp: z
    .number()
    .int()
    .min(1589428800000)
    .optional()
    .describe(
      "Timestamp of the earliest result to fetch. If omitted the most recent results are fetched.",
    ),
  offset: z
    .number()
    .int()
    .nonnegative()
    .optional()
    .describe("Offset of the item at which to begin the response."),
  limit: z
    .number()
    .int()
    .nonnegative()
    .max(1000)
    .optional()
    .describe("Limit results to the given amount."),
});
export type GetResultsQuery = z.infer<typeof GetResultsQuerySchema>;

export const GetResultsResponseSchema = responseWithData(
  z.array(ResultMinifiedSchema),
);
export type GetResultsResponse = z.infer<typeof GetResultsResponseSchema>;

export const GetResultByIdPathSchema = z.object({
  resultId: IdSchema,
});
export type GetResultByIdPath = z.infer<typeof GetResultByIdPathSchema>;

export const GetResultByIdResponseSchema = responseWithData(ResultSchema);

export type GetResultByIdResponse = z.infer<typeof GetResultByIdResponseSchema>;

export const AddResultRequestSchema = z.object({
  result: CompletedEventSchema,
  // the compressed event log, sent for results that may become the saved
  // event log. Beside `result` so the result hash is unaffected.
  eventLog: CompressedEventLogSchema.optional(),
});
export type AddResultRequest = z.infer<typeof AddResultRequestSchema>;

export const AddResultResponseSchema = responseWithData(
  PostResultResponseSchema,
);
export type AddResultResponse = z.infer<typeof AddResultResponseSchema>;

export const UpdateResultTagsRequestSchema = z.object({
  tagIds: z.array(IdSchema),
  resultId: IdSchema,
});
export type UpdateResultTagsRequest = z.infer<
  typeof UpdateResultTagsRequestSchema
>;
export const UpdateResultTagsResponseSchema = responseWithData(
  z.object({
    tagPbs: z.array(IdSchema),
  }),
);
export type UpdateResultTagsResponse = z.infer<
  typeof UpdateResultTagsResponseSchema
>;

export const UPDATE_RESULT_TAGS_BATCH_MAX_RESULTS = 100;
export const UpdateResultTagsBatchRequestSchema = z.object({
  resultIds: z.array(IdSchema).min(1).max(UPDATE_RESULT_TAGS_BATCH_MAX_RESULTS),
  addTagIds: z.array(IdSchema),
  removeTagIds: z.array(IdSchema),
});
export type UpdateResultTagsBatchRequest = z.infer<
  typeof UpdateResultTagsBatchRequestSchema
>;
export const UpdateResultTagsBatchResponseSchema = responseWithData(
  z.object({
    tagPbs: z.array(IdSchema),
  }),
);
export type UpdateResultTagsBatchResponse = z.infer<
  typeof UpdateResultTagsBatchResponseSchema
>;

export const GetLastResultResponseSchema = responseWithData(ResultSchema);
export type GetLastResultResponse = z.infer<typeof GetLastResultResponseSchema>;

const c = initContract();
export const resultsContract = c.router(
  {
    get: {
      summary: "get results",
      description: "Gets up to 1000 results",
      method: "GET",
      path: "",
      query: GetResultsQuerySchema.strict(),
      responses: {
        200: GetResultsResponseSchema,
      },
      metadata: meta({
        authenticationOptions: {
          acceptApeKeys: true,
        },
        rateLimit: {
          normal: "resultsGet",
          apeKey: "resultsGetApe",
        },
      }),
    },
    getById: {
      summary: "get result by id",
      description: "Get result by id",
      method: "GET",
      path: "/id/:resultId",
      pathParams: GetResultByIdPathSchema,
      responses: {
        200: GetResultByIdResponseSchema,
      },
      metadata: meta({
        authenticationOptions: {
          acceptApeKeys: true,
        },
        rateLimit: {
          normal: "resultByIdGet",
          apeKey: "resultByIdGetApe",
        },
      }),
    },
    add: {
      summary: "add result",
      description: "Add a test result for the current user",
      method: "POST",
      path: "",
      body: AddResultRequestSchema.strict(),
      responses: {
        200: AddResultResponseSchema,
        460: MonkeyClientError.describe("Test too short"),
        461: MonkeyClientError.describe("Result hash invalid"),
        462: MonkeyClientError.describe("Result spacing invalid"),
        463: MonkeyClientError.describe("Result data invalid"),
        464: MonkeyClientError.describe("Missing key data"),
        465: MonkeyClientError.describe("Bot detected"),
        466: MonkeyClientError.describe("Duplicate result"),
      },
      metadata: meta({
        rateLimit: "resultsAdd",
        requireConfiguration: {
          path: "results.savingEnabled",
          invalidMessage: "Results are not being saved at this time.",
        },
      }),
    },
    updateTags: {
      summary: "update result tags",
      description: "Labels a result with the specified tags",
      method: "PATCH",
      path: "/tags",
      body: UpdateResultTagsRequestSchema.strict(),
      responses: {
        200: UpdateResultTagsResponseSchema,
      },
      metadata: meta({
        rateLimit: "resultsTagsUpdate",
      }),
    },
    updateTagsBatch: {
      summary: "update tags of multiple results",
      description:
        "Adds and removes tags on up to 100 results at once. Tags not listed are left untouched.",
      method: "PATCH",
      path: "/tags/batch",
      body: UpdateResultTagsBatchRequestSchema.strict(),
      responses: {
        200: UpdateResultTagsBatchResponseSchema,
      },
      metadata: meta({
        rateLimit: "resultsTagsBatchUpdate",
      }),
    },
    getLast: {
      summary: "get last result",
      description: "Gets a user's last saved result",
      path: "/last",
      method: "GET",
      responses: {
        200: GetLastResultResponseSchema,
      },
      metadata: meta({
        authenticationOptions: {
          acceptApeKeys: true,
        },
        rateLimit: "resultsGet",
      }),
    },
  },
  {
    pathPrefix: "/results",
    strictStatusCodes: true,
    metadata: meta({
      openApiTags: "results",
    }),
    commonResponses: CommonResponses,
  },
);
