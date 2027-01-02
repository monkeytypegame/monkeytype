import { AdminLevel } from "@monkeytype/schemas/admin";

import type {
  AddLinkRequest,
  AddPsaRequest,
  AuditEntry,
} from "@monkeytype/contracts/admin";

import { api } from "./api";
import { buildPatch } from "./configuration";
import { can } from "./me";

/** What the audit log stores instead of a secret, see redact.ts */
const REMOVED = "[removed]";

type Undo = () => Promise<{ status: number; body: unknown }>;

/**
 * Sends the opposite of an entry's action, which ends up in the audit log too.
 * @returns null if it can't be undone
 */
export function getUndo(entry: AuditEntry): Undo | null {
  const [target = ""] = entry.target;
  const from = entry.changes[0]?.from;
  if (!entry.success || entry.changes.length === 0) return null;
  // the old value isn't known anymore
  if (JSON.stringify(entry.changes.map((it) => it.from)).includes(REMOVED)) {
    return null;
  }

  const params = { uid: target };
  switch (entry.action) {
    case "updateConfiguration": {
      const configuration = buildPatch(
        entry.changes
          .filter((it) => it.from !== undefined)
          .map((it) => [it.field, it.from]),
      );
      return allowed("updateConfiguration", async () =>
        api.updateConfiguration({ body: { configuration } }),
      );
    }
    case "setBanned":
      return allowed("setBanned", async () =>
        api.setBanned({ params, body: { banned: from as boolean } }),
      );
    case "setCanReport":
      return allowed("setCanReport", async () =>
        api.setCanReport({ params, body: { canReport: from as boolean } }),
      );
    case "setNote":
      return allowed("setNote", async () =>
        api.setNote({ params, body: { note: from as string } }),
      );
    case "setEmail":
      return allowed("setEmail", async () =>
        api.setEmail({ params, body: { email: from as string } }),
      );
    case "setAdminLevel":
      return allowed("setAdminLevel", async () =>
        api.setAdminLevel({
          params: { id: target },
          body: { level: from as AdminLevel },
        }),
      );
    case "addLink":
      return allowed("deleteLink", async () =>
        api.deleteLink({ params: { path: target } }),
      );
    case "deleteLink":
      return allowed("addLink", async () =>
        api.addLink({
          body: { path: target, ...(from as Omit<AddLinkRequest, "path">) },
        }),
      );
    case "deleteTool":
      return allowed("addTool", async () =>
        api.addTool({
          body: { name: entry.changes[0]?.field ?? "", url: from as string },
        }),
      );
    case "deletePsa":
      // old ones can lack a level, which shows them as a notice
      return allowed("addPsa", async () => {
        const psa = from as Omit<AddPsaRequest, "level"> &
          Partial<AddPsaRequest>;
        return api.addPsa({ body: { ...psa, level: psa.level ?? 0 } });
      });
    default:
      return null;
  }
}

function allowed(endpoint: Parameters<typeof can>[0], undo: Undo): Undo | null {
  return can(endpoint) ? undo : null;
}
