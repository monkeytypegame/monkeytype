import { api, load } from "./api";
import { startSession } from "./session";

export async function signIn(): Promise<void> {
  const { challengeId, options } = await load(api.getLoginOptions());
  const credential = await navigator.credentials.get({
    publicKey: PublicKeyCredential.parseRequestOptionsFromJSON(
      options as unknown as PublicKeyCredentialRequestOptionsJSON,
    ),
  });
  const { session, expiresAt } = await load(
    api.login({ body: { challengeId, credential: toJson(credential) } }),
  );
  startSession({ token: session, expiresAt });
}

export async function register(invite: string): Promise<void> {
  const { challengeId, options } = await load(
    api.getRegistrationOptions({ body: { invite } }),
  );
  const credential = await navigator.credentials.create({
    publicKey: PublicKeyCredential.parseCreationOptionsFromJSON(
      options as unknown as PublicKeyCredentialCreationOptionsJSON,
    ),
  });
  const { session, expiresAt } = await load(
    api.register({
      body: { invite, challengeId, credential: toJson(credential) },
    }),
  );
  startSession({ token: session, expiresAt });
}

function toJson(credential: Credential | null): Record<string, unknown> {
  if (!(credential instanceof PublicKeyCredential)) {
    throw new Error("No passkey was used");
  }
  return credential.toJSON() as unknown as Record<string, unknown>;
}
