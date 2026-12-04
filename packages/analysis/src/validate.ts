import type {
  AdaptiveTestMeta,
  GoalKind,
  GoalSpec,
  KeyEventV1_1,
  LogSettingsV1_1,
  LogSource,
  Platform,
  RawLogV1_1,
  ValidationIssue,
  ValidationResult,
} from "./types";

const VALID_PLATFORMS: ReadonlySet<string> = new Set<Platform>([
  "mac",
  "win",
  "linux",
  "other",
]);

const VALID_SOURCES: ReadonlySet<string> = new Set<LogSource>([
  "free",
  "assessment",
  "drill",
]);

const VALID_GOAL_KINDS: ReadonlySet<string> = new Set<GoalKind>([
  "peak",
  "sustained",
]);

const ULID_PATTERN = /^[0-9A-HJKMNP-TV-Z]{26}$/;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isFiniteNonNegative(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0;
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.length > 0;
}

/** Checks whether a string matches the canonical 26-character Crockford Base32 ULID format. */
export function isValidUlid(value: string): boolean {
  return ULID_PATTERN.test(value);
}

function validateSettings(
  value: unknown,
  issues: ValidationIssue[],
): LogSettingsV1_1 | null {
  if (!isRecord(value)) {
    issues.push({ path: "settings", message: "must be an object" });
    return null;
  }

  const stopOnError = value["stopOnError"];
  if (typeof stopOnError !== "string" && typeof stopOnError !== "boolean") {
    issues.push({
      path: "settings.stopOnError",
      message: "must be a string or boolean",
    });
  }

  const blindMode = value["blindMode"];
  if (typeof blindMode !== "boolean") {
    issues.push({ path: "settings.blindMode", message: "must be a boolean" });
  }

  const lazyMode = value["lazyMode"];
  if (typeof lazyMode !== "boolean") {
    issues.push({ path: "settings.lazyMode", message: "must be a boolean" });
  }

  const emulatedLayout = value["emulatedLayout"];
  if (emulatedLayout !== null && typeof emulatedLayout !== "string") {
    issues.push({
      path: "settings.emulatedLayout",
      message: "must be a string or null",
    });
  }

  const source = value["source"];
  if (typeof source !== "string" || !VALID_SOURCES.has(source)) {
    issues.push({
      path: "settings.source",
      message: 'must be one of "free", "assessment", "drill"',
    });
  }

  if (issues.length > 0) {
    return null;
  }

  return {
    stopOnError: stopOnError as string | boolean,
    blindMode: blindMode as boolean,
    lazyMode: lazyMode as boolean,
    emulatedLayout: emulatedLayout as string | null,
    source: source as LogSource,
  };
}

function validateGoal(
  value: unknown,
  issues: ValidationIssue[],
): GoalSpec | null {
  if (!isRecord(value)) {
    issues.push({ path: "goal", message: "must be an object" });
    return null;
  }

  const startIssues = issues.length;

  const id = value["id"];
  if (id !== undefined && !isNonEmptyString(id)) {
    issues.push({
      path: "goal.id",
      message: "must be a non-empty string when present",
    });
  }

  const mode = value["mode"];
  if (!isNonEmptyString(mode)) {
    issues.push({ path: "goal.mode", message: "must be a non-empty string" });
  }

  const mode2 = value["mode2"];
  const validMode2 =
    isNonEmptyString(mode2) ||
    (typeof mode2 === "number" && Number.isFinite(mode2));
  if (!validMode2) {
    issues.push({
      path: "goal.mode2",
      message: "must be a non-empty string or finite number",
    });
  }

  const language = value["language"];
  if (!isNonEmptyString(language)) {
    issues.push({
      path: "goal.language",
      message: "must be a non-empty string",
    });
  }

  const wordlistHash = value["wordlistHash"];
  if (wordlistHash !== undefined && !isNonEmptyString(wordlistHash)) {
    issues.push({
      path: "goal.wordlistHash",
      message: "must be a non-empty string when present",
    });
  }

  const punctuation = value["punctuation"];
  if (punctuation !== undefined && typeof punctuation !== "boolean") {
    issues.push({
      path: "goal.punctuation",
      message: "must be a boolean when present",
    });
  }

  const numbers = value["numbers"];
  if (numbers !== undefined && typeof numbers !== "boolean") {
    issues.push({
      path: "goal.numbers",
      message: "must be a boolean when present",
    });
  }

  const layout = value["layout"];
  if (layout !== undefined && !isNonEmptyString(layout)) {
    issues.push({
      path: "goal.layout",
      message: "must be a non-empty string when present",
    });
  }

  const targetWpm = value["targetWpm"];
  if (
    targetWpm !== undefined &&
    (typeof targetWpm !== "number" ||
      !Number.isFinite(targetWpm) ||
      targetWpm <= 0)
  ) {
    issues.push({
      path: "goal.targetWpm",
      message: "must be a positive finite number when present",
    });
  }

  const kind = value["kind"];
  if (typeof kind !== "string" || !VALID_GOAL_KINDS.has(kind)) {
    issues.push({
      path: "goal.kind",
      message: 'must be "peak" or "sustained"',
    });
  }

  if (issues.length > startIssues) {
    return null;
  }

  const goal: GoalSpec = {
    mode: mode as string,
    mode2: mode2 as string | number,
    language: language as string,
    kind: kind as GoalKind,
  };
  if (id !== undefined) goal.id = id as string;
  if (wordlistHash !== undefined) goal.wordlistHash = wordlistHash as string;
  if (punctuation !== undefined) goal.punctuation = punctuation as boolean;
  if (numbers !== undefined) goal.numbers = numbers as boolean;
  if (layout !== undefined) goal.layout = layout as string;
  if (targetWpm !== undefined) goal.targetWpm = targetWpm as number;

  return goal;
}

function validateAdaptive(
  value: unknown,
  issues: ValidationIssue[],
): AdaptiveTestMeta | null {
  if (!isRecord(value)) {
    issues.push({
      path: "adaptive",
      message: "must be an object when present",
    });
    return null;
  }
  const startIssues = issues.length;
  const kind = value["kind"];
  if (kind !== "adaptive" && kind !== "probe") {
    issues.push({
      path: "adaptive.kind",
      message: 'must be "adaptive" or "probe"',
    });
  }
  const policyVersion = value["policyVersion"];
  if (!isNonEmptyString(policyVersion)) {
    issues.push({
      path: "adaptive.policyVersion",
      message: "must be a non-empty string",
    });
  }
  const p = value["p"];
  if (!isFiniteNonNegative(p) || p > 1) {
    issues.push({ path: "adaptive.p", message: "must be a number in [0, 1]" });
  }
  const targets = value["targets"];
  if (
    targets !== undefined &&
    (!Array.isArray(targets) || !targets.every(isNonEmptyString))
  ) {
    issues.push({
      path: "adaptive.targets",
      message: "must be an array of non-empty strings when present",
    });
  }
  if (issues.length > startIssues) return null;

  const meta: AdaptiveTestMeta = {
    kind: kind as AdaptiveTestMeta["kind"],
    policyVersion: policyVersion as string,
    p: p as number,
  };
  if (targets !== undefined) meta.targets = [...(targets as string[])];
  return meta;
}

function validateEvents(
  value: unknown,
  issues: ValidationIssue[],
): KeyEventV1_1[] | null {
  if (!Array.isArray(value)) {
    issues.push({ path: "events", message: "must be an array" });
    return null;
  }

  const startIssues = issues.length;
  const events: KeyEventV1_1[] = [];
  let prevT = -Infinity;

  for (let i = 0; i < value.length; i += 1) {
    const item: unknown = value[i];
    const prefix = `events[${i}]`;
    if (!isRecord(item)) {
      issues.push({ path: prefix, message: "must be an object" });
      continue;
    }

    const t = item["t"];
    const d = item["d"];
    const code = item["code"];
    const key = item["key"];
    const repeat = item["repeat"];

    if (!isFiniteNonNegative(t)) {
      issues.push({
        path: `${prefix}.t`,
        message: "must be a non-negative finite number",
      });
    } else if (t < prevT) {
      issues.push({
        path: `${prefix}.t`,
        message: `must be non-decreasing (${t} < ${prevT})`,
      });
    }

    if (d !== null && !isFiniteNonNegative(d)) {
      issues.push({
        path: `${prefix}.d`,
        message: "must be a non-negative finite number or null",
      });
    }

    if (!isNonEmptyString(code)) {
      issues.push({
        path: `${prefix}.code`,
        message: "must be a non-empty string",
      });
    }

    if (!isNonEmptyString(key)) {
      issues.push({
        path: `${prefix}.key`,
        message: "must be a non-empty string",
      });
    }

    if (repeat !== undefined && typeof repeat !== "boolean") {
      issues.push({
        path: `${prefix}.repeat`,
        message: "must be a boolean when present",
      });
    }

    if (isFiniteNonNegative(t)) {
      prevT = t;
    }

    if (issues.length === startIssues) {
      const ev: KeyEventV1_1 = {
        t: t as number,
        d: d as number | null,
        code: code as string,
        key: key as string,
      };
      if (typeof repeat === "boolean") {
        ev.repeat = repeat;
      }
      events.push(ev);
    }
  }

  return issues.length === startIssues ? events : null;
}

/**
 * Validates an unknown value against the locked Raw Keystroke Log v1.1 schema.
 * Safe for untrusted IndexedDB / JSON import/export data.
 */
export function validateRawLogV1_1(
  input: unknown,
): ValidationResult<RawLogV1_1> {
  if (!isRecord(input)) {
    return {
      ok: false,
      issues: [{ path: "", message: "log must be a JSON object" }],
    };
  }

  const issues: ValidationIssue[] = [];

  if (input["v"] !== "1.1") {
    issues.push({ path: "v", message: 'must equal "1.1"' });
  }

  const logId = input["logId"];
  if (!isNonEmptyString(logId)) {
    issues.push({ path: "logId", message: "must be a non-empty string" });
  }

  const resultId = input["resultId"];
  if (resultId !== undefined && !isNonEmptyString(resultId)) {
    issues.push({
      path: "resultId",
      message: "must be a non-empty string when present",
    });
  }

  const aborted = input["aborted"];
  if (typeof aborted !== "boolean") {
    issues.push({ path: "aborted", message: "must be a boolean" });
  }

  const abortedAt = input["abortedAt"];
  if (abortedAt !== undefined && !isFiniteNonNegative(abortedAt)) {
    issues.push({
      path: "abortedAt",
      message: "must be a non-negative finite number when present",
    });
  }

  const startedAt = input["startedAt"];
  if (!isFiniteNonNegative(startedAt)) {
    issues.push({
      path: "startedAt",
      message: "must be a non-negative finite epoch ms number",
    });
  }

  const appVersion = input["appVersion"];
  if (!isNonEmptyString(appVersion)) {
    issues.push({ path: "appVersion", message: "must be a non-empty string" });
  }

  if (input["clock"] !== "event.timeStamp") {
    issues.push({ path: "clock", message: 'must equal "event.timeStamp"' });
  }

  const previewMs = input["previewMs"];
  if (!isFiniteNonNegative(previewMs)) {
    issues.push({
      path: "previewMs",
      message: "must be a non-negative finite number",
    });
  }

  const platform = input["platform"];
  if (typeof platform !== "string" || !VALID_PLATFORMS.has(platform)) {
    issues.push({
      path: "platform",
      message: 'must be one of "mac", "win", "linux", "other"',
    });
  }

  const target = input["target"];
  if (typeof target !== "string") {
    issues.push({ path: "target", message: "must be a string" });
  }

  const settingsIssues: ValidationIssue[] = [];
  const settings = validateSettings(input["settings"], settingsIssues);
  issues.push(...settingsIssues);

  const goalIssues: ValidationIssue[] = [];
  const goal = validateGoal(input["goal"], goalIssues);
  issues.push(...goalIssues);

  const eventIssues: ValidationIssue[] = [];
  const events = validateEvents(input["events"], eventIssues);
  issues.push(...eventIssues);

  const adaptive =
    input["adaptive"] === undefined
      ? undefined
      : validateAdaptive(input["adaptive"], issues);

  if (
    issues.length > 0 ||
    settings === null ||
    goal === null ||
    events === null
  ) {
    return { ok: false, issues };
  }

  const log: RawLogV1_1 = {
    v: "1.1",
    logId: logId as string,
    aborted: aborted as boolean,
    startedAt: startedAt as number,
    appVersion: appVersion as string,
    clock: "event.timeStamp",
    previewMs: previewMs as number,
    platform: platform as Platform,
    settings,
    goal,
    target: target as string,
    events,
  };
  if (resultId !== undefined) {
    log.resultId = resultId as string;
  }
  if (abortedAt !== undefined) {
    log.abortedAt = abortedAt as number;
  }
  if (adaptive) {
    log.adaptive = adaptive;
  }

  return { ok: true, value: log };
}

/** Type guard for RawLogV1_1. */
export function isRawLogV1_1(input: unknown): input is RawLogV1_1 {
  return validateRawLogV1_1(input).ok;
}

/**
 * Parses a JSON string or unknown object into a validated RawLogV1_1.
 * Throws a descriptive Error if JSON parsing or validation fails.
 */
export function parseRawLogV1_1(input: unknown): RawLogV1_1 {
  let raw: unknown = input;
  if (typeof input === "string") {
    try {
      raw = JSON.parse(input) as unknown;
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : String(error);
      throw new Error(`Invalid RawLogV1_1 JSON: ${msg}`);
    }
  }

  const result = validateRawLogV1_1(raw);
  if (!result.ok) {
    const summary = result.issues
      .slice(0, 5)
      .map((issue) =>
        issue.path.length > 0
          ? `${issue.path}: ${issue.message}`
          : issue.message,
      )
      .join("; ");
    throw new Error(`Invalid RawLogV1_1: ${summary}`);
  }

  return result.value;
}
