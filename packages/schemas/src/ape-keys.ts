import { z } from "zod";
import { IdSchema, slug } from "./util";

export const ApeKeyNameSchema = slug().max(20);

export const ApeKeyUserDefinedSchema = z.object({
  name: ApeKeyNameSchema,
  enabled: z.boolean(),
});

export const ApeKeySchema = ApeKeyUserDefinedSchema.extend({
  createdOn: z.number().min(0),
  modifiedOn: z.number().min(0),
  lastUsedOn: z.number().min(0).or(z.literal(-1)),
  /** Set by us, for example after a leak. Users can't change it. */
  blocked: z.boolean().optional(),
});
export type ApeKey = z.infer<typeof ApeKeySchema>;

export const ApeKeysSchema = z.record(IdSchema, ApeKeySchema);
export type ApeKeys = z.infer<typeof ApeKeysSchema>;
