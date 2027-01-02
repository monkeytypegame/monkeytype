import { beforeEach, describe, expect, it, vi } from "vitest";
import * as FirebaseAdmin from "../../src/init/firebase-admin";
import { updateUserEmail, updateUserPassword } from "../../src/utils/auth";

describe("auth utils", () => {
  const updateUser = vi.fn();
  const revokeRefreshTokens = vi.fn();

  beforeEach(() => {
    updateUser.mockReset();
    revokeRefreshTokens.mockReset();
    vi.spyOn(FirebaseAdmin, "default").mockReturnValue({
      auth: () => ({ updateUser, revokeRefreshTokens }),
    } as never);
  });

  it("signs the user out everywhere", async () => {
    await updateUserPassword("uid", "sw0rdf1sh");

    expect(updateUser).toHaveBeenCalledWith("uid", { password: "sw0rdf1sh" });
    expect(revokeRefreshTokens).toHaveBeenCalledWith("uid");
  });

  it("keeps the user signed in if the password is refused", async () => {
    updateUser.mockRejectedValue(new Error("refused"));

    await expect(updateUserPassword("uid", "sw0rdf1sh")).rejects.toThrow(
      "refused",
    );
    expect(revokeRefreshTokens).not.toHaveBeenCalled();
  });

  it("leaves signing out after an email change to the caller", async () => {
    await updateUserEmail("uid", "new@example.com");

    expect(updateUser).toHaveBeenCalledWith("uid", {
      email: "new@example.com",
      emailVerified: false,
    });
    expect(revokeRefreshTokens).not.toHaveBeenCalled();
  });
});
