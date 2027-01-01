import { describe, it, expect } from "vitest";
import { NewPasswordSchema } from "../src/users";

describe("NewPasswordSchema", () => {
  // allowedNonAlphanumericCharacters of our Firebase password policy
  it.each([..."^$*.[]{}()?\"!@#%&/\\,><':;|_~`-"])(
    "accepts %s as special character",
    (special) => {
      expect(NewPasswordSchema.safeParse(`Passw0rd${special}`).success).toBe(
        true,
      );
    },
  );

  it.each([
    ["Passw0rd+", "must contain at least one special character"],
    ["Passw0rd=", "must contain at least one special character"],
    ["PASSW0RD!", "must contain at least one lowercase letter"],
    ["passw0rd!", "must contain at least one capital letter"],
    ["Password!", "must contain at least one number"],
    ["Pass0!", "must be at least 8 characters"],
    [`Passw0rd!${"a".repeat(56)}`, "must be at most 64 characters"],
  ])("rejects %s", (password, message) => {
    expect(
      NewPasswordSchema.safeParse(password).error?.issues.map(
        (it) => it.message,
      ),
    ).toEqual([message]);
  });
});
