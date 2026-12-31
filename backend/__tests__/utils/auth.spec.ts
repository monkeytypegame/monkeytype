import { beforeEach, describe, expect, it, vi } from "vitest";
import * as FirebaseAdmin from "../../src/init/firebase-admin";
import { updateUserPassword } from "../../src/utils/auth";

describe("updateUserPassword", () => {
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
});
