import { z } from "zod";
import { IdSchema } from "./util";

/**
 * Admin panel levels, lowest first. Each level can do everything the ones
 * before it can. Which endpoint needs which level is declared on the endpoint:
 * `requireAdminLevel` in @monkeytype/contracts/admin.
 */
export const AdminLevelSchema = z.enum(["moderator", "admin", "owner"]);
export type AdminLevel = z.infer<typeof AdminLevelSchema>;

export function hasAdminLevel(
  level: AdminLevel,
  required: AdminLevel,
): boolean {
  const levels = AdminLevelSchema.options;
  return levels.indexOf(level) >= levels.indexOf(required);
}

export const AdminAccountNameSchema = z.string().trim().min(1).max(32);

export const AdminAccountSchema = z.object({
  _id: IdSchema,
  name: AdminAccountNameSchema,
  level: AdminLevelSchema,
  createdAt: z.number().int().nonnegative(),
  lastLoginAt: z.number().int().nonnegative().optional(),
  passkeys: z.array(
    z.object({
      credentialId: z.string(),
      createdAt: z.number().int().nonnegative(),
      lastUsedAt: z.number().int().nonnegative().optional(),
    }),
  ),
  /** can't sign in until an owner unlocks them */
  locked: z.boolean(),
  /** set while an invite link that wasn't used yet is valid */
  inviteExpiresAt: z.number().int().nonnegative().optional(),
});
export type AdminAccount = z.infer<typeof AdminAccountSchema>;
