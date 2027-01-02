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
import MonkeyError, { isFirebaseError } from "./error";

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

export async function updateUserEmail(
  uid: string,
  email: string,
): Promise<UserRecord> {
  await revokeTokensByUid(uid);
  return await FirebaseAdmin().auth().updateUser(uid, {
    email,
    emailVerified: false,
  });
}

export type PasswordInfo = {
  /** ms since epoch; for a user who never changed their password this equals the account creation time */
  updatedAt?: number;
  /** true when the password timestamp still equals the account creation time */
  neverChanged?: boolean;
};

/**
 * Fetches when the user's password was last changed, from the Identity
 * Toolkit admin API. Not exposed by the firebase-admin SDK's UserRecord.
 *
 * Firebase stamps passwordUpdatedAt at signup, so "never changed" can only be
 * detected by comparing it to the account creation time (they are equal for a
 * user who never changed their password).
 *
 * The lookup response also contains passwordHash; only the timestamps above
 * are read here and nothing from the response is logged.
 */
export async function getPasswordInfo(uid: string): Promise<PasswordInfo> {
  const credential = FirebaseAdmin().app().options.credential;
  if (credential === undefined) {
    return {};
  }

  const accessToken = await credential.getAccessToken();

  const response = await fetch(
    "https://identitytoolkit.googleapis.com/v1/accounts:lookup",
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${accessToken.access_token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ localId: [uid] }),
    },
  );

  if (!response.ok) {
    throw new MonkeyError(
      response.status,
      "Identity toolkit lookup failed",
      "getPasswordInfo",
      uid,
    );
  }

  const data = (await response.json()) as {
    users?: { passwordUpdatedAt?: number; createdAt?: number | string }[];
  };

  const user = data.users?.[0];
  const updatedAt = user?.passwordUpdatedAt;
  // the lookup returns createdAt as a string and passwordUpdatedAt as a number
  const createdAt =
    user?.createdAt === undefined ? undefined : Number(user.createdAt);

  return {
    updatedAt,
    neverChanged:
      updatedAt !== undefined &&
      createdAt !== undefined &&
      updatedAt === createdAt
        ? true
        : undefined,
  };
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

export async function sendForgotPasswordEmail(email: string): Promise<void> {
  try {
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
  } catch (err) {
    if (isFirebaseError(err) && err.errorInfo.code !== "auth/user-not-found") {
      // oxlint-disable-next-line only-throw-error
      throw err;
    }
  }
}
