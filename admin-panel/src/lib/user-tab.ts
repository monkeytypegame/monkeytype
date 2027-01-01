import { z } from "zod";

export const UserTabSchema = z
  .enum(["results", "personal bests", "logs", "login", "config"])
  .catch("results");
export type UserTab = z.infer<typeof UserTabSchema>;
