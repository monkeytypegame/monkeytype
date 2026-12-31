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

/**
 * Fetches the timestamp (ms since epoch) at which the user's password was last
 * changed, from the Identity Toolkit admin API. Not exposed by the firebase-admin
 * SDK's UserRecord.
 *
 * NOTE: for a user who has never changed their password, this equals their
 * account creation time - Firebase stamps it at signup.
 *
 * The lookup response also contains passwordHash; only passwordUpdatedAt is
 * read here and nothing from the response is logged.
 */
export async function getPasswordUpdatedAt(
  uid: string,
): Promise<number | undefined> {
  const credential = FirebaseAdmin().app().options.credential;
  if (credential === undefined) {
    return undefined;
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
      "getPasswordUpdatedAt",
      uid,
    );
  }

  const data = (await response.json()) as {
    users?: { passwordUpdatedAt?: number }[];
  };

  return data.users?.[0]?.passwordUpdatedAt;
}

export async function updateUserPassword(
  uid: string,
  password: string,
): Promise<UserRecord> {
  await revokeTokensByUid(uid);
  return await FirebaseAdmin().auth().updateUser(uid, {
    password,
  });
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
