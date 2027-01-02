import * as Configuration from "../../init/configuration";
import { MonkeyResponse } from "../../utils/monkey-response";
import { CONFIGURATION_FORM_SCHEMA } from "../../constants/base-configuration";
import {
  ConfigurationSchemaResponse,
  GetConfigurationResponse,
  PartialConfiguration,
  PatchConfigurationRequest,
} from "@monkeytype/contracts/configuration";
import MonkeyError from "../../utils/error";
import { MonkeyRequest } from "../types";
import { addImportantLog } from "../../dal/logs";
import { flattenObjectDeep } from "../../utils/misc";
import { AuditChange } from "@monkeytype/contracts/admin";
import { Context } from "../../middlewares/context";
import { addAuditEntry } from "../admin-audit";

export async function getConfiguration(
  _req: MonkeyRequest,
): Promise<GetConfigurationResponse> {
  const currentConfiguration = await Configuration.getCachedConfiguration(true);
  return new MonkeyResponse("Configuration retrieved", currentConfiguration);
}

export async function getSchema(
  _req: MonkeyRequest,
): Promise<ConfigurationSchemaResponse> {
  return new MonkeyResponse(
    "Configuration schema retrieved",
    CONFIGURATION_FORM_SCHEMA,
  );
}

export async function updateConfiguration(
  req: MonkeyRequest<undefined, PatchConfigurationRequest>,
): Promise<MonkeyResponse> {
  await applyConfiguration(req.body.configuration, req.ctx);
  return new MonkeyResponse("Configuration updated", null);
}

let lastUpdate: Promise<void> = Promise.resolve();

/**
 * Also logs what changed, and adds it to the admin panel's audit log.
 * One at a time, otherwise the changes of another one end up in the same log.
 */
export async function applyConfiguration(
  configuration: PartialConfiguration,
  ctx: Context,
): Promise<void> {
  const update = lastUpdate.then(async () => patchAndLog(configuration, ctx));
  lastUpdate = update.catch(() => undefined);
  return update;
}

async function patchAndLog(
  configuration: PartialConfiguration,
  ctx: Context,
): Promise<void> {
  const before = await Configuration.getCachedConfiguration();
  const success = await Configuration.patchConfiguration(configuration);

  if (!success) {
    void addAuditEntry(ctx, {
      action: "updateConfiguration",
      success: false,
      target: [],
      changes: [],
    });
    throw new MonkeyError(500, "Configuration update failed");
  }

  const changes = getChanges(
    before,
    await Configuration.getCachedConfiguration(),
  );
  if (changes.length > 0) {
    void addImportantLog(
      "configuration_updated",
      {
        // like `users.signUp: true -> false`
        changes: changes.map(
          ({ field, from, to }) =>
            `${field}: ${JSON.stringify(from)} -> ${JSON.stringify(to)}`,
        ),
      },
      ctx.decodedToken.uid,
    );
    void addAuditEntry(ctx, {
      action: "updateConfiguration",
      success: true,
      target: [],
      changes,
    });
  }
}

function getChanges(before: object, after: object): AuditChange[] {
  const oldValues = flattenObjectDeep(before as Record<string, unknown>);
  const newValues = flattenObjectDeep(after as Record<string, unknown>);
  const keys = new Set([...Object.keys(oldValues), ...Object.keys(newValues)]);

  return [...keys]
    .map((field) => ({
      field,
      from: oldValues[field],
      to: newValues[field],
    }))
    .filter(({ from, to }) => JSON.stringify(from) !== JSON.stringify(to));
}
