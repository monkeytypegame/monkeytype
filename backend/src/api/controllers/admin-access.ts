import {
  AddAdminRequest,
  AdminIdParams,
  AdminPasskeyParams,
  AdminSessionResponse,
  GetAdminsResponse,
  GetMeResponse,
  InviteRequest,
  InviteResponse,
  PasskeyLoginRequest,
  PasskeyOptionsResponse,
  RegisterPasskeyRequest,
  SetAdminLevelRequest,
} from "@monkeytype/contracts/admin";
import { tryCatch } from "@monkeytype/util/trycatch";
import { ObjectId } from "mongodb";
import * as AdminAccountsDal from "../../dal/admin-accounts";
import { AdminSession } from "../../middlewares/context";
import MonkeyError from "../../utils/error";
import { MonkeyResponse } from "../../utils/monkey-response";
import * as Passkeys from "../../utils/passkeys";
import { addImportantLog } from "../../dal/logs";
import { addAuditEntry, RecordChanges } from "../admin-audit";
import { MonkeyRequest } from "../types";

const LOGIN_FAILED = "Could not sign in with this passkey";
const INVITE_INVALID = "This invite is invalid or expired";

export async function getLoginOptions(
  _req: MonkeyRequest,
): Promise<PasskeyOptionsResponse> {
  const { challenge, options } = await Passkeys.buildLoginOptions();
  const challengeId = await AdminAccountsDal.addChallenge(challenge);
  return new MonkeyResponse("Login started", { challengeId, options });
}

export async function login(
  req: MonkeyRequest<undefined, PasskeyLoginRequest>,
): Promise<AdminSessionResponse> {
  const { challengeId, credential } = req.body;

  const challenge = await AdminAccountsDal.takeChallenge(challengeId);
  if (challenge === null || challenge.accountId !== undefined) {
    throw new MonkeyError(401, LOGIN_FAILED);
  }

  const credentialId = credential["id"];
  const account =
    typeof credentialId === "string"
      ? await AdminAccountsDal.getByPasskey(credentialId)
      : null;
  const passkey = account?.passkeys.find(
    (it) => it.credentialId === credentialId,
  );
  if (account === null || passkey === undefined) {
    throw new MonkeyError(401, LOGIN_FAILED);
  }

  const counter = await Passkeys.verifyLogin(
    credential,
    challenge.challenge,
    passkey,
  );
  if (counter === null) {
    logAccess(req, account, "signIn", false);
    throw new MonkeyError(401, LOGIN_FAILED);
  }

  await AdminAccountsDal.updatePasskeyUse(passkey.credentialId, counter);
  const { data: session, error } = await tryCatch(
    startSession(account._id, passkey.credentialId),
  );
  // fails if they're locked out or the passkey was just removed
  logAccess(req, account, "signIn", error === null);
  if (error !== null) throw error;
  return session;
}

export async function getRegistrationOptions(
  req: MonkeyRequest<undefined, InviteRequest>,
): Promise<PasskeyOptionsResponse> {
  const account = await AdminAccountsDal.getByInvite(req.body.invite);
  if (account === null) throw new MonkeyError(401, INVITE_INVALID);

  const { challenge, options } =
    await Passkeys.buildRegistrationOptions(account);
  const challengeId = await AdminAccountsDal.addChallenge(
    challenge,
    account._id,
  );
  return new MonkeyResponse("Registration started", { challengeId, options });
}

export async function register(
  req: MonkeyRequest<undefined, RegisterPasskeyRequest>,
): Promise<AdminSessionResponse> {
  const { invite, challengeId, credential } = req.body;

  const account = await AdminAccountsDal.getByInvite(invite);
  if (account === null) throw new MonkeyError(401, INVITE_INVALID);

  const challenge = await AdminAccountsDal.takeChallenge(challengeId);
  if (
    !challenge?.accountId?.equals(account._id) ||
    challenge.confirms !== undefined
  ) {
    throw new MonkeyError(401, "This took too long, please try again");
  }

  const passkey = await Passkeys.verifyRegistration(
    credential,
    challenge.challenge,
  );
  if (passkey === null) {
    throw new MonkeyError(400, "Could not verify this passkey");
  }

  const added = await AdminAccountsDal.addPasskey(account._id, invite, passkey);
  if (!added) throw new MonkeyError(401, INVITE_INVALID);

  logAccess(req, account, "addPasskey", true);
  return await startSession(account._id, passkey.credentialId);
}

/** Like withAuditLog, for those who don't have a session yet. */
function logAccess(
  req: Pick<MonkeyRequest, "ctx">,
  { _id, name, level }: AdminAccountsDal.DBAdminAccount,
  action: string,
  success: boolean,
): void {
  const admin = { accountId: _id.toHexString(), name, level };
  void addImportantLog(
    "admin_action",
    { action, success, target: name },
    admin.accountId,
  );
  void addAuditEntry(
    { ...req.ctx, admin },
    { action, success, target: [], changes: [] },
  );
}

async function startSession(
  accountId: ObjectId,
  credentialId: string,
): Promise<AdminSessionResponse> {
  const { token, expiresAt } = await AdminAccountsDal.createSession(
    accountId,
    credentialId,
  );
  return new MonkeyResponse("Signed in", { session: token, expiresAt });
}

/** The signed in admin. Endpoints without a level don't have one. */
function getAdmin(req: Pick<MonkeyRequest, "ctx">): AdminSession {
  if (req.ctx.admin === undefined) throw new MonkeyError(401, "Please sign in");
  return req.ctx.admin;
}

/**
 * For actions that a stolen session isn't enough for.
 * @param action what exactly gets confirmed, like `deploy backend 895bc4c`
 */
export async function startConfirmation(
  req: Pick<MonkeyRequest, "ctx">,
  action: string,
): Promise<PasskeyOptionsResponse> {
  const account = await AdminAccountsDal.get(getAdmin(req).accountId);
  const { challenge, options } = await Passkeys.buildLoginOptions(account);
  const challengeId = await AdminAccountsDal.addChallenge(
    challenge,
    account._id,
    action,
  );
  return new MonkeyResponse("Confirmation started", { challengeId, options });
}

/** Throws unless the admin's own passkey confirmed exactly this action. */
export async function assertConfirmed(
  req: Pick<MonkeyRequest, "ctx">,
  action: string,
  { challengeId, credential }: PasskeyLoginRequest,
): Promise<void> {
  const account = await AdminAccountsDal.get(getAdmin(req).accountId);
  const challenge = await AdminAccountsDal.takeChallenge(challengeId);
  const passkey = account.passkeys.find(
    (it) => it.credentialId === credential["id"],
  );
  const counter =
    passkey !== undefined &&
    challenge?.confirms === action &&
    challenge.accountId?.equals(account._id)
      ? await Passkeys.verifyLogin(credential, challenge.challenge, passkey)
      : null;
  // not a 401, that would end the session
  if (passkey === undefined || counter === null) {
    throw new MonkeyError(403, "Could not confirm this with your passkey");
  }
  await AdminAccountsDal.updatePasskeyUse(passkey.credentialId, counter);
}

export async function getMe(req: MonkeyRequest): Promise<GetMeResponse> {
  const { accountId, name, level } = getAdmin(req);
  return new MonkeyResponse("Admin retrieved", { _id: accountId, name, level });
}

export async function logout(req: MonkeyRequest): Promise<MonkeyResponse> {
  const token = req.raw.headers.authorization?.split(" ")[1];
  if (token !== undefined) await AdminAccountsDal.deleteSession(token);
  return new MonkeyResponse("Signed out", null);
}

export async function getAdmins(
  _req: MonkeyRequest,
): Promise<GetAdminsResponse> {
  return new MonkeyResponse(
    "Admins retrieved",
    await AdminAccountsDal.getAll(),
  );
}

export async function addAdmin(
  req: MonkeyRequest<undefined, AddAdminRequest>,
  recordChanges: RecordChanges,
): Promise<InviteResponse> {
  const { name, level } = req.body;
  const id = await AdminAccountsDal.create(name, level);
  recordChanges([{ field: "level", to: level }]);
  return await invite(id);
}

export async function createInvite(
  req: MonkeyRequest<undefined, undefined, AdminIdParams>,
  recordChanges: RecordChanges,
): Promise<InviteResponse> {
  const { name } = await AdminAccountsDal.get(req.params.id);
  recordChanges([{ field: "name", from: name, to: name }]);
  return await invite(req.params.id);
}

async function invite(id: string): Promise<InviteResponse> {
  const { token, expiresAt } = await AdminAccountsDal.createInvite(id);
  return new MonkeyResponse("Invite created", { invite: token, expiresAt });
}

export async function setAdminLevel(
  req: MonkeyRequest<undefined, SetAdminLevelRequest, AdminIdParams>,
  recordChanges: RecordChanges,
): Promise<MonkeyResponse> {
  const { id } = req.params;
  const { level } = req.body;
  const { name, level: previous } = await AdminAccountsDal.get(id);

  await AdminAccountsDal.setLevel(id, level);
  recordChanges([{ field: `level of ${name}`, from: previous, to: level }]);
  return new MonkeyResponse("Level changed", null);
}

export async function removeAdmin(
  req: MonkeyRequest<undefined, undefined, AdminIdParams>,
  recordChanges: RecordChanges,
): Promise<MonkeyResponse> {
  const { id } = req.params;
  const { name, level } = await AdminAccountsDal.get(id);

  await AdminAccountsDal.remove(id);
  recordChanges([{ field: `level of ${name}`, from: level }]);
  return new MonkeyResponse("Access removed", null);
}

export async function removePasskey(
  req: MonkeyRequest<undefined, undefined, AdminPasskeyParams>,
  recordChanges: RecordChanges,
): Promise<MonkeyResponse> {
  const { id, credentialId } = req.params;
  const { name, passkeys } = await AdminAccountsDal.get(id);

  await AdminAccountsDal.removePasskey(id, credentialId);
  recordChanges([
    {
      field: `passkeys of ${name}`,
      from: passkeys.length,
      to: passkeys.length - 1,
    },
  ]);
  return new MonkeyResponse("Passkey removed", null);
}

export async function lockAdmins(
  req: MonkeyRequest,
  recordChanges: RecordChanges,
): Promise<MonkeyResponse> {
  const names = await AdminAccountsDal.lockAllExcept(getAdmin(req).accountId);
  recordChanges(names.map((name) => ({ field: `locked ${name}`, to: true })));
  return new MonkeyResponse(
    "Everybody is signed out, and only you can sign in again",
    null,
  );
}

export async function unlockAdmin(
  req: MonkeyRequest<undefined, undefined, AdminIdParams>,
  recordChanges: RecordChanges,
): Promise<MonkeyResponse> {
  const { id } = req.params;
  const { name } = await AdminAccountsDal.get(id);

  await AdminAccountsDal.unlock(id);
  recordChanges([{ field: `locked ${name}`, from: true, to: false }]);
  return new MonkeyResponse("Account unlocked", null);
}
