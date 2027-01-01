/**
 * Creates an owner of the admin panel and prints the invite to set up their
 * passkey with. For the first owner, or if every owner lost their passkey.
 *
 * usage: node dist/cli/admin-invite.js <name>
 * in dev: tsx src/cli/admin-invite.ts <name>
 */
import "dotenv/config";
import { AdminAccountNameSchema } from "@monkeytype/schemas/admin";
import * as AdminAccountsDal from "../dal/admin-accounts";
import * as AdminAuditDal from "../dal/admin-audit";
import * as db from "../init/db";

async function main(): Promise<void> {
  const name = AdminAccountNameSchema.safeParse(process.argv[2]);
  if (!name.success) {
    console.error("Provide a name");
    process.exit(1);
  }

  await db.connect();
  const id = await AdminAccountsDal.create(name.data, "owner");
  const { token } = await AdminAccountsDal.createInvite(id);
  await AdminAuditDal.add({
    actor: "server",
    action: "addAdmin",
    success: true,
    target: [name.data],
    changes: [{ field: "level", to: "owner" }],
  });
  const origin = process.env["ADMIN_PANEL_ORIGIN"] ?? "http://localhost:3002";
  console.log(`Valid for 24 hours, works once:\n${origin}/register#${token}`);
  await db.close();
}

void main();
