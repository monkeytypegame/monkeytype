import { addImportantLog } from "../dal/logs";
import { MonkeyResponse } from "../utils/monkey-response";
import { MonkeyRequest } from "./types";

type Handler<TQuery, TBody, TResponse> = (
  req: MonkeyRequest<TQuery, TBody>,
) => Promise<MonkeyResponse<TResponse>>;

/**
 * Logs which admin did what to whom, also if it failed, because it can fail halfway.
 * Alerts depend on the format, see monitoring/loki/rules in monkeytype-infrastructure.
 */
export function withAuditLog<TQuery, TBody, TResponse>(
  action: string,
  getTarget: (req: MonkeyRequest<TQuery, TBody>) => string | string[],
  handler: Handler<TQuery, TBody, TResponse>,
): Handler<TQuery, TBody, TResponse> {
  return async (req) => {
    let success = false;
    try {
      const response = await handler(req);
      success = true;
      return response;
    } finally {
      void addImportantLog(
        "admin_action",
        { action, success, target: getTarget(req) },
        req.ctx.decodedToken.uid,
      );
    }
  };
}
