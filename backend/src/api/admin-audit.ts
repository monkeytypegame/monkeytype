import { AuditChange } from "@monkeytype/contracts/admin";
import { tryCatch } from "@monkeytype/util/trycatch";
import * as AuditDal from "../dal/admin-audit";
import { addImportantLog } from "../dal/logs";
import { Context } from "../middlewares/context";
import Logger from "../utils/logger";
import { MonkeyResponse } from "../utils/monkey-response";
import { MonkeyRequest } from "./types";

/** Records what an action changed, for the audit log. */
export type RecordChanges = (changes: AuditChange[]) => void;

type Handler<TQuery, TBody, TParams, TResponse> = (
  req: MonkeyRequest<TQuery, TBody, TParams>,
  recordChanges: RecordChanges,
) => Promise<MonkeyResponse<TResponse>>;

/**
 * Logs which admin did what to whom, also if it failed, because it can fail halfway.
 * Alerts depend on the format, see monitoring/loki/rules in monkeytype-infrastructure.
 */
export function withAuditLog<TQuery, TBody, TParams, TResponse>(
  action: string,
  getTarget: (req: MonkeyRequest<TQuery, TBody, TParams>) => string | string[],
  handler: Handler<TQuery, TBody, TParams, TResponse>,
): (
  req: MonkeyRequest<TQuery, TBody, TParams>,
) => Promise<MonkeyResponse<TResponse>> {
  return async (req) => {
    let success = false;
    let changes: AuditChange[] = [];
    try {
      const response = await handler(req, (it) => {
        changes = it;
      });
      success = true;
      return response;
    } finally {
      const target = getTarget(req);
      void addImportantLog(
        "admin_action",
        { action, success, target },
        req.ctx.decodedToken.uid,
      );
      void addAuditEntry(req.ctx, { action, success, target, changes });
    }
  };
}

export async function addAuditEntry(
  ctx: Context,
  entry: {
    action: string;
    success: boolean;
    target: string | string[];
    changes: AuditChange[];
  },
): Promise<void> {
  const { error } = await tryCatch(
    AuditDal.add({
      ...entry,
      actor: ctx.admin?.name ?? ctx.decodedToken.uid,
      target: [entry.target].flat(),
      // mongodb stores undefined as null
      changes: entry.changes.map(({ field, from, to }) => ({
        field,
        ...(from !== undefined && { from }),
        ...(to !== undefined && { to }),
      })),
    }),
  );
  if (error) {
    Logger.error(`Could not add to the admin audit log: ${error.message}`);
  }
}
