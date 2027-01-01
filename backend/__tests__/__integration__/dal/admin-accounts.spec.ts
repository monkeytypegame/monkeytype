import { ObjectId } from "mongodb";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import * as AdminAccountsDal from "../../../src/dal/admin-accounts";
import * as db from "../../../src/init/db";

const passkey = (): AdminAccountsDal.DBPasskey => ({
  credentialId: new ObjectId().toHexString(),
  publicKey: "key",
  counter: 0,
  transports: [],
  createdAt: 1,
});

async function givenAdmin(
  level: "moderator" | "owner",
  withPasskey = true,
): Promise<ObjectId> {
  const id = await AdminAccountsDal.create("bob", level);
  const _id = new ObjectId(id);
  if (withPasskey) {
    const { token } = await AdminAccountsDal.createInvite(id);
    await AdminAccountsDal.addPasskey(_id, token, passkey());
  }
  return _id;
}

const ownersWhoCanSignIn = async (): Promise<number> =>
  (await AdminAccountsDal.getAll()).filter(
    (it) => it.level === "owner" && !it.locked && it.passkeys.length > 0,
  ).length;

describe("AdminAccountsDal", () => {
  beforeAll(async () => {
    await AdminAccountsDal.createIndicies();
  });
  beforeEach(async () => {
    await db.adminPanelCollection("admin-accounts").deleteMany({});
  });

  it("should only store hashes of invites and sessions", async () => {
    const id = await givenAdmin("owner");
    const invite = await AdminAccountsDal.createInvite(id.toHexString());
    const session = await AdminAccountsDal.createSession(id);

    const stored = JSON.stringify([
      await db.adminPanelCollection("admin-accounts").find().toArray(),
      await db.adminPanelCollection("admin-sessions").find().toArray(),
    ]);
    expect(stored).not.toContain(invite.token);
    expect(stored).not.toContain(session.token);
  });

  it("should use up an invite", async () => {
    const id = await givenAdmin("moderator", false);
    const { token } = await AdminAccountsDal.createInvite(id.toHexString());

    expect((await AdminAccountsDal.getByInvite(token))?._id).toEqual(id);
    expect(await AdminAccountsDal.addPasskey(id, token, passkey())).toBe(true);
    expect(await AdminAccountsDal.addPasskey(id, token, passkey())).toBe(false);
    expect(await AdminAccountsDal.getByInvite(token)).toBeNull();
  });

  it("should expire invites and sessions", async () => {
    const id = await givenAdmin("moderator", false);
    const invite = await AdminAccountsDal.createInvite(id.toHexString());
    const session = await AdminAccountsDal.createSession(id);
    expect(await AdminAccountsDal.getSession(session.token)).not.toBeNull();

    vi.useFakeTimers({ toFake: ["Date"], now: invite.expiresAt + 1 });
    try {
      expect(await AdminAccountsDal.getByInvite(invite.token)).toBeNull();
      expect(await AdminAccountsDal.getSession(session.token)).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it("should apply a changed level and a removal to open sessions", async () => {
    await givenAdmin("owner");
    const id = await givenAdmin("moderator");
    const { token } = await AdminAccountsDal.createSession(id);

    await AdminAccountsDal.setLevel(id.toHexString(), "admin");
    expect((await AdminAccountsDal.getSession(token))?.level).toBe("admin");

    await AdminAccountsDal.remove(id.toHexString());
    expect(await AdminAccountsDal.getSession(token)).toBeNull();
  });

  it("should keep an owner who can sign in", async () => {
    const id = (await givenAdmin("owner")).toHexString();
    await givenAdmin("owner", false); // can't sign in yet

    await expect(AdminAccountsDal.remove(id)).rejects.toThrow("another owner");
    await expect(AdminAccountsDal.setLevel(id, "moderator")).rejects.toThrow(
      "another owner",
    );

    await givenAdmin("owner");
    await AdminAccountsDal.remove(id);
  });

  it("should keep an owner if two demote or remove each other at once", async () => {
    for (const change of [
      async (id: string) => AdminAccountsDal.setLevel(id, "admin"),
      AdminAccountsDal.remove,
    ]) {
      const ids = [await givenAdmin("owner"), await givenAdmin("owner")];

      await Promise.allSettled(ids.map(async (id) => change(id.toHexString())));

      const owners = (await AdminAccountsDal.getAll()).filter(
        (it) => it.level === "owner",
      );
      expect(owners.length).toBeGreaterThan(0);
    }
  });

  it("should keep an owner if two remove each other's passkey at once", async () => {
    // it's a race, so try it more than once
    for (let i = 0; i < 10; i++) {
      await db.adminPanelCollection("admin-accounts").deleteMany({});
      await givenAdmin("owner");
      await givenAdmin("owner");

      await Promise.allSettled(
        (await AdminAccountsDal.getAll()).map(async ({ _id, passkeys }) =>
          AdminAccountsDal.removePasskey(
            _id,
            passkeys[0]?.credentialId as string,
          ),
        ),
      );
      expect(await ownersWhoCanSignIn()).toBeGreaterThan(0);
    }
  });

  it("should keep an owner if one locks the other out while losing access", async () => {
    for (const attack of [
      async (id: string) => AdminAccountsDal.setLevel(id, "moderator"),
      async (id: string) => {
        const { passkeys } = await AdminAccountsDal.get(id);
        await AdminAccountsDal.removePasskey(
          id,
          passkeys[0]?.credentialId as string,
        );
      },
    ]) {
      await db.adminPanelCollection("admin-accounts").deleteMany({});
      const me = (await givenAdmin("owner")).toHexString();
      await givenAdmin("owner");

      // the check of who is allowed to lock happens before this
      await attack(me);
      await expect(AdminAccountsDal.lockAllExcept(me)).rejects.toThrow(
        "not an owner",
      );
      expect(await ownersWhoCanSignIn()).toBe(1);
    }
  });

  it("should remove a passkey and sign its admin out", async () => {
    const id = await givenAdmin("owner");
    const { token: invite } = await AdminAccountsDal.createInvite(
      id.toHexString(),
    );
    const stolen = passkey();
    await AdminAccountsDal.addPasskey(id, invite, stolen);
    const session = await AdminAccountsDal.createSession(id);
    const remove = async (credentialId: string): Promise<void> =>
      AdminAccountsDal.removePasskey(id.toHexString(), credentialId);

    await remove(stolen.credentialId);
    expect(await AdminAccountsDal.getSession(session.token)).toBeNull();
    expect(await AdminAccountsDal.getByPasskey(stolen.credentialId)).toBeNull();
    await expect(remove(stolen.credentialId)).rejects.toThrow("not found");

    // the last one only when somebody else can still manage access
    const [last] = (await AdminAccountsDal.get(id.toHexString())).passkeys;
    const lastId = last?.credentialId as string;
    await givenAdmin("moderator");
    await expect(remove(lastId)).rejects.toThrow("last passkey");
    await givenAdmin("owner");
    await remove(lastId);
    expect((await AdminAccountsDal.get(id.toHexString())).passkeys).toEqual([]);
  });

  it("should lock everybody except for one out", async () => {
    const me = await givenAdmin("owner");
    const other = await givenAdmin("owner");
    const sessions = [
      await AdminAccountsDal.createSession(me),
      await AdminAccountsDal.createSession(other),
    ];
    const invite = await AdminAccountsDal.createInvite(me.toHexString());

    expect(await AdminAccountsDal.lockAllExcept(me.toHexString())).toEqual([
      "bob",
    ]);

    // mine could be the stolen ones
    for (const { token } of sessions) {
      expect(await AdminAccountsDal.getSession(token)).toBeNull();
    }
    expect(await AdminAccountsDal.getByInvite(invite.token)).toBeNull();

    await AdminAccountsDal.createSession(me);
    await expect(AdminAccountsDal.createSession(other)).rejects.toThrow(
      "locked out",
    );
    const late = await AdminAccountsDal.createInvite(other.toHexString());
    expect(await AdminAccountsDal.getByInvite(late.token)).toBeNull();
    // nobody could unlock the others anymore
    await expect(AdminAccountsDal.remove(me.toHexString())).rejects.toThrow(
      "another owner",
    );

    await AdminAccountsDal.unlock(other.toHexString());
    const { token } = await AdminAccountsDal.createSession(other);
    expect(await AdminAccountsDal.getSession(token)).not.toBeNull();
  });

  it("should only take a challenge once", async () => {
    const id = await AdminAccountsDal.addChallenge("challenge");

    expect(await AdminAccountsDal.takeChallenge(id)).toMatchObject({
      challenge: "challenge",
    });
    expect(await AdminAccountsDal.takeChallenge(id)).toBeNull();
    expect(await AdminAccountsDal.takeChallenge("not an id")).toBeNull();
  });
});
