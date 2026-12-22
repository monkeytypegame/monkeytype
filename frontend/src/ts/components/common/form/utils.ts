import { AnyFieldApi } from "@tanstack/solid-form";
import { NewPasswordSchema, PasswordSchema } from "@monkeytype/schemas/users";
import { z, ZodSchema, ZodString } from "zod";

import { isDevEnvironment } from "../../../utils/env";

export type ValidationResult = { type: "error" | "warning"; message: string };
export function fromSchema<T>(
  schema: ZodSchema<T>,
  options?: {
    convert?: (value: T) => T;
  },
): (args: { value: T }) => undefined | string[] {
  return ({ value }) => {
    const convertedValue = options?.convert?.(value) ?? value;
    const result = schema.safeParse(convertedValue);
    return result.success
      ? undefined
      : result.error.issues.map((it) => it.message);
  };
}

export function handleResult(
  field: AnyFieldApi,
  results: ValidationResult[] | undefined,
): undefined | string[] {
  const byType = Object.groupBy(results ?? [], (it) => it.type);
  const warnings = byType.warning?.map((it) => it.message) ?? [];
  // sync (or clear) the warning meta on every validation pass, but only write
  // it when it actually changes, so unchanged passes don't wake every
  // FieldIndicator subscriber on each keystroke
  const meta = field.getMeta() as {
    hasWarning?: boolean;
    warnings?: string[];
  };
  if (
    meta.hasWarning !== warnings.length > 0 ||
    !meta.warnings?.every((it, i) => it === warnings[i]) ||
    (meta.warnings?.length ?? 0) !== warnings.length
  ) {
    field.setMeta((m) => ({
      ...m,
      hasWarning: warnings.length > 0,
      warnings,
    }));
  }
  return byType.error?.map((it) => it.message);
}

type ValidatorCallback<T> = (args: { value: T }) => string | undefined;

export function allFieldsMandatory<T extends object>(): ValidatorCallback<T> {
  return ({ value }: { value: T }): string | undefined => {
    const hasInvalid = Object.values(value).some(
      (v) => v === undefined || v === "",
    );

    return hasInvalid ? "all fields are mandatory" : undefined;
  };
}

export function fieldMandatory<T>(message?: string): ValidatorCallback<T> {
  return ({ value }) => {
    return value !== undefined && value !== ""
      ? undefined
      : (message ?? "mandatory");
  };
}

/**
 * Returns the Zod schema for password validation.
 *
 * Set `isNew: true` for registration/creation flows (strict rules).
 * Omit it for re-authentication flows (lenient: just non-empty).
 *
 * @param options - Set `isNew: true` for password creation/registration.
 * @returns A Zod string schema.
 */
export function getPasswordSchema(options?: { isNew: boolean }): ZodString {
  if (!options?.isNew) return PasswordSchema;
  if (isDevEnvironment()) return z.string().min(6);
  return NewPasswordSchema;
}
