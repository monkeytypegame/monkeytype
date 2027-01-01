import { describe, expect, it } from "vitest";
import { ReportUserCommentSchema } from "../src/users";

describe("ReportUserCommentSchema", () => {
  it.for(["", "just a comment.", "...", "two\nlines", undefined])(
    "accepts %j",
    (comment) => {
      expect(ReportUserCommentSchema.safeParse(comment).success).toBe(true);
    },
  );

  it.for(["a/b", "<b>", "a".repeat(251)])("rejects %j", (comment) => {
    expect(ReportUserCommentSchema.safeParse(comment).success).toBe(false);
  });
});
