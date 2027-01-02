import { AdminAccount, AdminLevel } from "@monkeytype/schemas/admin";
import { createHash, randomBytes } from "crypto";
import { Collection, Filter, ObjectId } from "mongodb";
import * as db from "../init/db";
import { AdminSession } from "../middlewares/context";
import MonkeyError from "../utils/error";
import { omit } from "../utils/misc";

const SESSION_DURATION = 8 * 60 * 60 * 1000;
const INVITE_DURATION = 24 * 60 * 60 * 1000;
const CHALLENGE_DURATION = 5 * 60 * 1000;

export type DBPasskey = {
  credentialId: string;
  /** base64url */
  publicKey: string;
  counter: number;
  transports: string[];
  createdAt: number;
  lastUsedAt?: number;
};

export type DBAdminAccount = {
  _id: ObjectId;
  name: string;
  level: AdminLevel;
  createdAt: number;
  lastLoginAt?: number;
  passkeys: DBPasskey[];
  /** can't sign in until an owner unlocks them */
  locked?: boolean;
  /** the same for everyone who got locked at once */
  lockId?: ObjectId;
  invite?: { tokenHash: string; expiresAt: number };
};

type DBSession = {
  _id: ObjectId;
  tokenHash: string;
  accountId: ObjectId;
  /** only valid as long as the account has this passkey */
  credentialId: string;
  expiresAt: Date;
};

type DBChallenge = {
  _id: ObjectId;
  challenge: string;
  /** who a passkey is created for, missing for logins */
  accountId?: ObjectId;
  /** the only action that it can confirm, missing for logins and new passkeys */
  confirms?: string;
  expiresAt: Date;
};

type Token = { token: string; expiresAt: number };

const getAccounts = (): Collection<DBAdminAccount> =>
  db.adminPanelCollection<DBAdminAccount>("admin-accounts");
const getSessions = (): Collection<DBSession> =>
  db.adminPanelCollection<DBSession>("admin-sessions");
const getChallenges = (): Collection<DBChallenge> =>
  db.adminPanelCollection<DBChallenge>("admin-challenges");

/** Only hashes are stored. redact.ts removes the prefix and what follows. */
function createToken(): string {
  return `mtadmin_${randomBytes(32).toString("base64url")}`;
}

function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export async function getAll(): Promise<AdminAccount[]> {
  const accounts = await getAccounts().find().sort({ createdAt: 1 }).toArray();
  return accounts.map(({ invite, passkeys, locked, ...account }) => ({
    ...account,
    _id: account._id.toHexString(),
    passkeys: passkeys.map(({ credentialId, createdAt, lastUsedAt }) => ({
      credentialId,
      createdAt,
      lastUsedAt,
    })),
    locked: locked === true,
    inviteExpiresAt:
      invite !== undefined && invite.expiresAt > Date.now()
        ? invite.expiresAt
        : undefined,
  }));
}

export async function get(id: string): Promise<DBAdminAccount> {
  const account = await getAccounts().findOne({ _id: new ObjectId(id) });
  if (account === null) throw new MonkeyError(404, "Account not found");
  return account;
}

export async function create(name: string, level: AdminLevel): Promise<string> {
  const { insertedId } = await getAccounts().insertOne({
    _id: new ObjectId(),
    name,
    level,
    createdAt: Date.now(),
    passkeys: [],
  });
  return insertedId.toHexString();
}

/** Replaces an earlier invite. */
export async function createInvite(id: string): Promise<Token> {
  const token = createToken();
  const expiresAt = Date.now() + INVITE_DURATION;
  const { matchedCount } = await getAccounts().updateOne(
    { _id: new ObjectId(id) },
    { $set: { invite: { tokenHash: hashToken(token), expiresAt } } },
  );
  if (matchedCount === 0) throw new MonkeyError(404, "Account not found");
  return { token, expiresAt };
}

const validInvite = (token: string): object => ({
  "invite.tokenHash": hashToken(token),
  "invite.expiresAt": { $gt: Date.now() },
  locked: { $ne: true },
});

export async function getByInvite(
  token: string,
): Promise<DBAdminAccount | null> {
  return await getAccounts().findOne(validInvite(token));
}

/**
 * Adds the passkey and uses up the invite, at once so that it only works once.
 * @returns whether the invite was still valid
 */
export async function addPasskey(
  id: ObjectId,
  invite: string,
  passkey: DBPasskey,
): Promise<boolean> {
  const { matchedCount } = await getAccounts().updateOne(
    { _id: id, ...validInvite(invite) },
    { $push: { passkeys: passkey }, $unset: { invite: "" } },
  );
  return matchedCount > 0;
}

export async function getByPasskey(
  credentialId: string,
): Promise<DBAdminAccount | null> {
  return await getAccounts().findOne({ "passkeys.credentialId": credentialId });
}

export async function updatePasskeyUse(
  credentialId: string,
  counter: number,
): Promise<void> {
  await getAccounts().updateOne(
    { "passkeys.credentialId": credentialId },
    {
      $set: {
        "passkeys.$.counter": counter,
        "passkeys.$.lastUsedAt": Date.now(),
      },
    },
  );
}

export async function setLevel(id: string, level: AdminLevel): Promise<void> {
  if (level !== "owner") await assertOtherOwner(id);
  const _id = new ObjectId(id);
  const previous = await getAccounts().findOneAndUpdate(
    { _id },
    { $set: { level } },
  );
  if (previous === null) throw new MonkeyError(404, "Account not found");
  if (previous.level !== "owner" || level === "owner") return;

  // two owners could have done this to each other at the same time
  try {
    await assertOtherOwner(id);
  } catch (e) {
    await getAccounts().updateOne({ _id }, { $set: { level: "owner" } });
    throw e;
  }
}

export async function remove(id: string): Promise<void> {
  // also makes sure that an owner is left
  await setLevel(id, "moderator");
  const _id = new ObjectId(id);
  // an owner could have made them one again at the same time
  const { deletedCount } = await getAccounts().deleteOne({
    _id,
    level: { $ne: "owner" },
  });
  if (deletedCount === 0) {
    throw new MonkeyError(409, "Somebody else just changed this account");
  }
  await getSessions().deleteMany({ accountId: _id });
}

/**
 * For when somebody might have stolen an admin's login. Also ends the sessions
 * of the one who stays and cancels all invites, those could be stolen as well.
 * @returns the names of who got locked
 */
export async function lockAllExcept(id: string): Promise<string[]> {
  const lockId = new ObjectId();
  await getAccounts().updateMany(
    { _id: { $ne: new ObjectId(id) }, locked: { $ne: true } },
    { $set: { locked: true, lockId } },
  );
  // another owner could have taken away the access of this one at the same time
  let isOwner = false;
  try {
    isOwner = await hasOwner({ _id: new ObjectId(id) });
  } finally {
    // also if the check failed
    if (!isOwner) {
      await getAccounts().updateMany(
        { lockId },
        { $unset: { locked: "", lockId: "" } },
      );
    }
  }
  if (!isOwner) {
    throw new MonkeyError(409, "You're not an owner with a passkey anymore");
  }
  const accounts = await getAccounts().find({ lockId }).toArray();
  await getSessions().deleteMany({});
  await getAccounts().updateMany({}, { $unset: { invite: "" } });
  return accounts.map((it) => it.name);
}

export async function unlock(id: string): Promise<void> {
  await getAccounts().updateOne(
    { _id: new ObjectId(id) },
    { $unset: { locked: "", lockId: "" } },
  );
}

/** Somebody always has to be able to manage access. */
async function assertOtherOwner(id: string): Promise<void> {
  if (!(await hasOwner({ _id: { $ne: new ObjectId(id) } }))) {
    throw new MonkeyError(409, "There has to be another owner with a passkey");
  }
}

/** Whether an owner can sign in. */
async function hasOwner(filter: Filter<DBAdminAccount> = {}): Promise<boolean> {
  const owner = await getAccounts().findOne({
    ...filter,
    level: "owner",
    locked: { $ne: true },
    "passkeys.0": { $exists: true },
  });
  return owner !== null;
}

/** Also ends their sessions, because any of them could be from this passkey. */
export async function removePasskey(
  id: string,
  credentialId: string,
): Promise<void> {
  const _id = new ObjectId(id);
  const previous = await getAccounts().findOneAndUpdate(
    { _id, "passkeys.credentialId": credentialId },
    { $pull: { passkeys: { credentialId } } },
  );
  const passkey = previous?.passkeys.find(
    (it) => it.credentialId === credentialId,
  );
  if (passkey === undefined) throw new MonkeyError(404, "Passkey not found");

  // checked afterwards, two owners could do this to each other at the same time.
  // For every level, because an owner can be a moderator for a moment, see setLevel
  let isOwnerLeft = false;
  try {
    isOwnerLeft = await hasOwner();
  } finally {
    // also if the check failed
    if (!isOwnerLeft) {
      await getAccounts().updateOne({ _id }, { $push: { passkeys: passkey } });
    }
  }
  if (!isOwnerLeft) {
    throw new MonkeyError(
      409,
      "This is the last passkey of the last owner, add another one first",
    );
  }
  await getSessions().deleteMany({ accountId: _id });
}

/** @param credentialId the passkey that they sign in with */
export async function createSession(
  accountId: ObjectId,
  credentialId: string,
): Promise<Token> {
  const { matchedCount } = await getAccounts().updateOne(
    {
      _id: accountId,
      locked: { $ne: true },
      "passkeys.credentialId": credentialId,
    },
    { $set: { lastLoginAt: Date.now() } },
  );
  if (matchedCount === 0) {
    throw new MonkeyError(
      403,
      "You're locked out or your passkey was removed, ask an owner",
    );
  }

  const token = createToken();
  const expiresAt = Date.now() + SESSION_DURATION;
  await getSessions().insertOne({
    _id: new ObjectId(),
    tokenHash: hashToken(token),
    accountId,
    credentialId,
    expiresAt: new Date(expiresAt),
  });
  return { token, expiresAt };
}

/**
 * Reads the account every time, so that a changed level or a removed passkey
 * applies right away.
 */
export async function getSession(token: string): Promise<AdminSession | null> {
  // mongodb can take a minute to delete expired documents
  const session = await getSessions().findOne({
    tokenHash: hashToken(token),
    expiresAt: { $gt: new Date() },
  });
  if (session === null) return null;

  const account = await getAccounts().findOne({
    _id: session.accountId,
    "passkeys.credentialId": session.credentialId,
  });
  if (account === null || account.locked) return null;
  const { _id, name, level } = account;
  return { accountId: _id.toHexString(), name, level };
}

export async function deleteSession(token: string): Promise<void> {
  await getSessions().deleteOne({ tokenHash: hashToken(token) });
}

export async function addChallenge(
  challenge: string,
  accountId?: ObjectId,
  confirms?: string,
): Promise<string> {
  const _id = new ObjectId();
  await getChallenges().insertOne({
    _id,
    challenge,
    ...(accountId !== undefined && { accountId }),
    ...(confirms !== undefined && { confirms }),
    expiresAt: new Date(Date.now() + CHALLENGE_DURATION),
  });
  return _id.toHexString();
}

/** A challenge only works once. */
export async function takeChallenge(
  id: string,
): Promise<Omit<DBChallenge, "_id"> | null> {
  if (!ObjectId.isValid(id)) return null;
  const challenge = await getChallenges().findOneAndDelete({
    _id: new ObjectId(id),
    expiresAt: { $gt: new Date() },
  });
  return challenge === null ? null : omit(challenge, ["_id"]);
}

export async function createIndicies(): Promise<void> {
  await getAccounts().createIndex(
    { "passkeys.credentialId": 1 },
    {
      unique: true,
      partialFilterExpression: { "passkeys.credentialId": { $exists: true } },
    },
  );
  await getSessions().createIndex({ tokenHash: 1 }, { unique: true });
  await getSessions().createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 });
  await getChallenges().createIndex(
    { expiresAt: 1 },
    { expireAfterSeconds: 0 },
  );
}
