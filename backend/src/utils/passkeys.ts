import {
  generateAuthenticationOptions,
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
  type AuthenticationResponseJSON,
  type RegistrationResponseJSON,
} from "@simplewebauthn/server";
import { tryCatch } from "@monkeytype/util/trycatch";
import { DBAdminAccount, DBPasskey } from "../dal/admin-accounts";
import MonkeyError from "./error";
import { isDevEnvironment } from "./misc";

export type PasskeyOptions = {
  challenge: string;
  options: Record<string, unknown>;
};

/** Passkeys only work on the site that they were created on. */
function getOrigin(): { origin: string; rpID: string } {
  const origin =
    process.env["ADMIN_PANEL_ORIGIN"] ??
    (isDevEnvironment() ? "http://localhost:3002" : undefined);
  if (origin === undefined || origin === "") {
    throw new MonkeyError(503, "ADMIN_PANEL_ORIGIN is not set");
  }
  return { origin, rpID: new URL(origin).hostname };
}

export async function buildRegistrationOptions(
  account: DBAdminAccount,
): Promise<PasskeyOptions> {
  const options = await generateRegistrationOptions({
    rpName: "Monkeytype admin",
    rpID: getOrigin().rpID,
    userName: account.name,
    userDisplayName: account.name,
    userID: new Uint8Array(account._id.id),
    excludeCredentials: account.passkeys.map((it) => ({
      id: it.credentialId,
      transports: it.transports,
    })),
    authenticatorSelection: {
      // lets the login find the account from the passkey
      residentKey: "required",
      userVerification: "required",
    },
  });
  return { challenge: options.challenge, options: { ...options } };
}

/** @param account only accepts its passkeys, otherwise any */
export async function buildLoginOptions(
  account?: DBAdminAccount,
): Promise<PasskeyOptions> {
  const options = await generateAuthenticationOptions({
    rpID: getOrigin().rpID,
    userVerification: "required",
    allowCredentials: account?.passkeys.map((it) => ({
      id: it.credentialId,
      transports: it.transports,
    })),
  });
  return { challenge: options.challenge, options: { ...options } };
}

/** @returns null if the response isn't valid */
export async function verifyRegistration(
  response: Record<string, unknown>,
  challenge: string,
): Promise<DBPasskey | null> {
  const { origin, rpID } = getOrigin();
  // throws on anything malformed
  const { data } = await tryCatch(
    verifyRegistrationResponse({
      response: response as unknown as RegistrationResponseJSON,
      expectedChallenge: challenge,
      expectedOrigin: origin,
      expectedRPID: rpID,
      requireUserVerification: true,
    }),
  );
  if (!data?.verified) return null;

  const { credential } = data.registrationInfo;
  return {
    credentialId: credential.id,
    publicKey: Buffer.from(credential.publicKey).toString("base64url"),
    counter: credential.counter,
    transports: credential.transports ?? [],
    createdAt: Date.now(),
  };
}

/** @returns the passkey's new counter, null if the response isn't valid */
export async function verifyLogin(
  response: Record<string, unknown>,
  challenge: string,
  passkey: DBPasskey,
): Promise<number | null> {
  const { origin, rpID } = getOrigin();
  const { data } = await tryCatch(
    verifyAuthenticationResponse({
      response: response as unknown as AuthenticationResponseJSON,
      expectedChallenge: challenge,
      expectedOrigin: origin,
      expectedRPID: rpID,
      requireUserVerification: true,
      credential: {
        id: passkey.credentialId,
        publicKey: new Uint8Array(Buffer.from(passkey.publicKey, "base64url")),
        counter: passkey.counter,
        transports: passkey.transports,
      },
    }),
  );
  return data?.verified ? data.authenticationInfo.newCounter : null;
}
