import { randomBytes } from "crypto";
import FirebaseAdmin from "./../init/firebase-admin";
import { LRUCache } from "lru-cache";
import {
  recordTokenCacheAccess,
  setTokenCacheLength,
  setTokenCacheSize,
} from "./prometheus";
import { type DecodedIdToken, UserRecord } from "firebase-admin/auth";
import { getFrontendUrl } from "./misc";
import emailQueue from "../queues/email-queue";
import * as UserDAL from "../dal/user";
import { isFirebaseError } from "./error";

const tokenCache = new LRUCache<string, DecodedIdToken>({
  max: 20000,
  maxSize: 50000000, // 50MB
  sizeCalculation: (token, key): number =>
    JSON.stringify(token).length + key.length, //sizeInBytes
});

const TOKEN_CACHE_BUFFER = 1000 * 60 * 5; // 5 minutes

export async function verifyIdToken(
  idToken: string,
  noCache = false,
): Promise<DecodedIdToken> {
  if (noCache) {
    return await FirebaseAdmin().auth().verifyIdToken(idToken, true);
  }

  setTokenCacheLength(tokenCache.size);
  setTokenCacheSize(tokenCache.calculatedSize ?? 0);

  const cached = tokenCache.get(idToken);

  if (cached) {
    const expirationDate = cached.exp * 1000 - TOKEN_CACHE_BUFFER;

    if (expirationDate < Date.now()) {
      recordTokenCacheAccess("hit_expired");
      tokenCache.delete(idToken);
    } else {
      recordTokenCacheAccess("hit");
      return cached;
    }
  } else {
    recordTokenCacheAccess("miss");
  }

  const decoded = await FirebaseAdmin().auth().verifyIdToken(idToken, true);
  tokenCache.set(idToken, decoded);
  return decoded;
}

/**
 * Doesn't sign the user out. Do that with revokeTokensByUid once the email is
 * saved everywhere, so that a failure there can't leave two different emails.
 */
export async function updateUserEmail(
  uid: string,
  email: string,
): Promise<UserRecord> {
  return await FirebaseAdmin().auth().updateUser(uid, {
    email,
    emailVerified: false,
  });
}

export async function updateUserPassword(
  uid: string,
  password: string,
): Promise<UserRecord> {
  // revoke last, a refused password must not sign the user out
  const user = await FirebaseAdmin().auth().updateUser(uid, {
    password,
  });
  await revokeTokensByUid(uid);
  return user;
}

export async function deleteUser(uid: string): Promise<void> {
  await revokeTokensByUid(uid);
  await FirebaseAdmin().auth().deleteUser(uid);
}

export async function revokeTokensByUid(uid: string): Promise<void> {
  await FirebaseAdmin().auth().revokeRefreshTokens(uid);
  for (const entry of tokenCache.entries()) {
    if (entry[1].uid === uid) {
      tokenCache.delete(entry[0]);
    }
  }
}

/** For anyone who asks, so it doesn't tell if the email couldn't be sent. */
export async function sendForgotPasswordEmail(email: string): Promise<void> {
  try {
    await sendPasswordResetEmail(email);
  } catch (err) {
    if (isFirebaseError(err) && err.errorInfo.code !== "auth/user-not-found") {
      // oxlint-disable-next-line only-throw-error
      throw err;
    }
  }
}

/** @throws if the email couldn't be sent */
export async function sendPasswordResetEmail(email: string): Promise<void> {
  const uid = (await FirebaseAdmin().auth().getUserByEmail(email)).uid;
  const { name } = await UserDAL.getPartialUser(
    uid,
    "request forgot password email",
    ["name"],
  );

  const link = await FirebaseAdmin()
    .auth()
    .generatePasswordResetLink(email, { url: getFrontendUrl() });

  await emailQueue.sendForgotPasswordEmail(email, name, link);
}

/** @returns null if the user doesn't exist in firebase */
export async function getAuthUser(uid: string): Promise<UserRecord | null> {
  try {
    return await FirebaseAdmin().auth().getUser(uid);
  } catch (err) {
    if (isFirebaseError(err) && err.errorInfo.code === "auth/user-not-found") {
      return null;
    }
    throw err;
  }
}

/** Nobody gets to see the password, the user has to reset it. */
export async function addRandomPassword(uid: string): Promise<void> {
  await FirebaseAdmin()
    .auth()
    .updateUser(uid, {
      // the prefix has every kind of character a password needs
      password: `aA1!${randomBytes(32).toString("base64url")}`,
    });
}

export async function unlinkProvider(
  uid: string,
  providerId: string,
): Promise<void> {
  await FirebaseAdmin()
    .auth()
    .updateUser(uid, { providersToUnlink: [providerId] });
}
