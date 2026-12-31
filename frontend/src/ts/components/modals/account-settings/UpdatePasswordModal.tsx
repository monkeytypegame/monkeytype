import { z } from "zod";

import Ape from "../../../ape";
import { reauthenticate, signOut, updatePassword } from "../../../auth/actions";
import { isAuthenticated, isUsingPasswordAuth } from "../../../auth/state";
import { showNoticeNotification } from "../../../states/notifications";
import { showSimpleModal } from "../../../states/simple-modal";
import { getPasswordSchema } from "../../common/form/utils";

export function showUpdatePasswordModal(): void {
  if (!isAuthenticated()) return;
  if (!isUsingPasswordAuth()) {
    showNoticeNotification("Password authentication is not enabled");
    return;
  }
  showSimpleModal({
    title: "Update password",
    schema: z.object({
      previousPass: getPasswordSchema(),
      newPassword: getPasswordSchema({ isNew: true }),
      newPassConfirm: getPasswordSchema({ isNew: true }),
    }),
    inputs: {
      previousPass: {
        placeholder: "current password",
        type: "password",
      },
      newPassword: {
        placeholder: "new password",
        type: "password",
      },
      newPassConfirm: {
        placeholder: "confirm new password",
        type: "password",
      },
    },
    buttonText: "update",
    execFn: async ({ previousPass, newPassword, newPassConfirm }) => {
      if (newPassword !== newPassConfirm) {
        return {
          status: "notice",
          message: "New passwords don't match",
        };
      }

      if (newPassword === previousPass) {
        return {
          status: "notice",
          message: "New password must be different from previous password",
        };
      }

      const reauth = await reauthenticate({
        method: "password",
        password: previousPass,
      });
      if (reauth.status !== "success") {
        // reauthenticate already told the user
        return { status: reauth.status, showNotification: false };
      }

      // the password itself is set client side: it never reaches our server
      const updated = await updatePassword(newPassword);
      if (updated.status !== "success") {
        // updatePassword already told the user
        return { status: updated.status, showNotification: false };
      }

      // revoke every session's tokens now that the password changed, so none
      // outlive it
      const revoked = await Ape.users.revokeAllTokens();

      if (revoked.status !== 200) {
        return {
          status: "error",
          message: "Password updated, but revoking sessions failed",
          notificationOptions: { response: revoked },
        };
      }

      signOut();

      return {
        status: "success",
        message: "Password updated",
      };
    },
  });
}
