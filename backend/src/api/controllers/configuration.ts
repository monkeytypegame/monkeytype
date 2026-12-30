import * as Configuration from "../../init/configuration";
import { MonkeyResponse } from "../../utils/monkey-response";
import { CONFIGURATION_FORM_SCHEMA } from "../../constants/base-configuration";
import {
  ConfigurationSchemaResponse,
  GetConfigurationResponse,
  PatchConfigurationRequest,
} from "@monkeytype/contracts/configuration";
import MonkeyError from "../../utils/error";
import { MonkeyRequest } from "../types";
import { addImportantLog } from "../../dal/logs";
import { flattenObjectDeep } from "../../utils/misc";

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
  const { configuration } = req.body;
  const { uid } = req.ctx.decodedToken;

  const before = await Configuration.getCachedConfiguration();
  const success = await Configuration.patchConfiguration(configuration);

  if (!success) {
    throw new MonkeyError(500, "Configuration update failed");
  }

  const changes = describeChanges(
    before,
    await Configuration.getCachedConfiguration(),
  );
  if (changes.length > 0) {
    void addImportantLog("configuration_updated", { changes }, uid);
  }

  return new MonkeyResponse("Configuration updated", null);
}

/** Every changed value, like `users.signUp: true -> false` */
function describeChanges(before: object, after: object): string[] {
  const oldValues = flattenObjectDeep(before as Record<string, unknown>);
  const newValues = flattenObjectDeep(after as Record<string, unknown>);
  const keys = new Set([...Object.keys(oldValues), ...Object.keys(newValues)]);

  return [...keys]
    .map((key) => ({
      key,
      from: JSON.stringify(oldValues[key]),
      to: JSON.stringify(newValues[key]),
    }))
    .filter(({ from, to }) => from !== to)
    .map(({ key, from, to }) => `${key}: ${from} -> ${to}`);
}
