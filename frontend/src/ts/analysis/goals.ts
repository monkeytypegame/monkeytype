import type { GoalKind, GoalSpec } from "@monkeytype/analysis";
import type {
  KeystrokeLogGoalsPayload,
  SyncedGoal,
} from "@monkeytype/contracts/keystroke-logs";
import { createSignal } from "solid-js";
import { z } from "zod";
import { generateUlid } from "./ulid";

export type LocalGoal = GoalSpec & {
  id: string;
  label: string;
  createdAt: number;
};

export type GoalInput = {
  label: string;
  mode: string;
  mode2: string | number;
  language: string;
  punctuation?: boolean;
  numbers?: boolean;
  layout?: string;
  targetWpm?: number;
  kind: GoalKind;
  wordlistHash?: string;
};

export type CaptureTestContext = {
  mode: string;
  mode2: string | number;
  language: string;
  punctuation?: boolean;
  numbers?: boolean;
  layout?: string | null;
};

const GOALS_STORAGE_KEY = "beavertype_analysis_goals_v1";

const GoalKindSchema = z.enum(["peak", "sustained"]);

const LocalGoalSchema = z.object({
  id: z.string().min(1),
  label: z.string().min(1),
  mode: z.string().min(1),
  mode2: z.union([z.string().min(1), z.number().finite()]),
  language: z.string().min(1),
  wordlistHash: z.string().min(1).optional(),
  punctuation: z.boolean().optional(),
  numbers: z.boolean().optional(),
  layout: z.string().min(1).optional(),
  targetWpm: z.number().finite().positive().optional(),
  kind: GoalKindSchema,
  createdAt: z.number().finite().nonnegative(),
});

const GoalsPersistedStateSchema = z.object({
  v: z.literal(1),
  activeGoalId: z.string().min(1).nullable(),
  updatedAt: z.number().finite().nonnegative().optional(),
  goals: z.array(LocalGoalSchema),
});

type GoalsPersistedState = z.infer<typeof GoalsPersistedStateSchema>;

export function inferGoalKind(mode: string, mode2: string | number): GoalKind {
  const numeric = typeof mode2 === "number" ? mode2 : Number(mode2);
  if (mode === "time" && Number.isFinite(numeric) && numeric >= 60) {
    return "sustained";
  }
  if (mode === "words" && Number.isFinite(numeric) && numeric >= 50) {
    return "sustained";
  }
  if (mode === "quote") {
    return "sustained";
  }
  return "peak";
}

export function formatLanguageLabel(language: string): string {
  return language
    .split("_")
    .map((part) => {
      const first = part[0];
      return first !== undefined ? first.toUpperCase() + part.slice(1) : part;
    })
    .join(" ");
}

export function formatGoalModeShort(
  mode: string,
  mode2: string | number,
): string {
  if (mode === "words") return `${mode2}w`;
  if (mode === "time") return `${mode2}s`;
  if (mode === "quote") return `quote ${mode2}`;
  return `${mode} ${mode2}`;
}

export function buildDefaultGoalLabel(input: {
  mode: string;
  mode2: string | number;
  language: string;
  targetWpm?: number;
  kind: GoalKind;
  punctuation?: boolean;
  numbers?: boolean;
}): string {
  const modeShort = formatGoalModeShort(input.mode, input.mode2);
  const langLabel = formatLanguageLabel(input.language);
  const extras: string[] = [];
  if (input.punctuation) extras.push("punct");
  if (input.numbers) extras.push("num");
  const extraPart = extras.length > 0 ? ` (${extras.join("+")})` : "";
  const kindLabel = input.kind === "peak" ? "Peak PB" : "Sustained";
  const targetPart =
    input.targetWpm !== undefined ? ` — ${input.targetWpm} WPM` : " —";
  return `${modeShort} ${langLabel}${extraPart}${targetPart} ${kindLabel}`;
}

export function normalizeLayoutName(layout: string | null | undefined): string {
  if (layout === undefined || layout === null) return "qwerty";
  const trimmed = layout.trim();
  if (trimmed === "" || trimmed === "default") return "qwerty";
  return trimmed;
}

export function buildGoalInputFromTestContext(
  ctx: CaptureTestContext,
  options?: { targetWpm?: number; kind?: GoalKind; label?: string },
): GoalInput {
  const mode = ctx.mode || "words";
  const mode2 =
    ctx.mode2 === "" || ctx.mode2 === undefined
      ? mode === "time"
        ? 15
        : 10
      : ctx.mode2;
  const language = ctx.language || "english";
  const kind = options?.kind ?? inferGoalKind(mode, mode2);
  const punctuation = Boolean(ctx.punctuation);
  const numbers = Boolean(ctx.numbers);
  const layout = normalizeLayoutName(ctx.layout);
  const targetWpm = options?.targetWpm;

  const customLabel = options?.label?.trim();
  return {
    label:
      customLabel !== undefined && customLabel !== ""
        ? customLabel
        : buildDefaultGoalLabel({
            mode,
            mode2,
            language,
            targetWpm,
            kind,
            punctuation,
            numbers,
          }),
    mode,
    mode2,
    language,
    punctuation,
    numbers,
    layout,
    targetWpm,
    kind,
  };
}

function createSeedGoal(seedContext?: CaptureTestContext): LocalGoal {
  const ctx: CaptureTestContext = seedContext ?? {
    mode: "words",
    mode2: 10,
    language: "english",
    punctuation: false,
    numbers: false,
    layout: "qwerty",
  };
  const input = buildGoalInputFromTestContext(ctx);
  return {
    id: `goal_${generateUlid()}`,
    ...input,
    createdAt: Date.now(),
  };
}

function readPersistedState(): GoalsPersistedState | null {
  if (typeof window === "undefined") {
    return null;
  }
  const storage = window.localStorage as Storage | undefined;
  if (storage === undefined) {
    return null;
  }
  try {
    const raw = storage.getItem(GOALS_STORAGE_KEY);
    if (raw === null) return null;
    const parsed: unknown = JSON.parse(raw);
    const result = GoalsPersistedStateSchema.safeParse(parsed);
    if (!result.success) return null;
    return result.data;
  } catch {
    return null;
  }
}

function writePersistedState(state: GoalsPersistedState): void {
  if (typeof window === "undefined") {
    return;
  }
  const storage = window.localStorage as Storage | undefined;
  if (storage === undefined) {
    return;
  }
  try {
    storage.setItem(GOALS_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore quota/storage errors in private browsing; in-memory state still works.
  }
}

let initialized = false;
let goalsUpdatedAt = 0;
const goalsChangeListeners = new Set<() => void>();
const [goalsSignal, setGoalsSignal] = createSignal<LocalGoal[]>([]);
const [activeGoalIdSignal, setActiveGoalIdSignal] = createSignal<string | null>(
  null,
);

function persistCurrent(options?: {
  touchUpdatedAt?: boolean;
  notifySync?: boolean;
}): void {
  if (options?.touchUpdatedAt === true) {
    goalsUpdatedAt = Date.now();
  }
  writePersistedState({
    v: 1,
    activeGoalId: activeGoalIdSignal(),
    updatedAt: goalsUpdatedAt,
    goals: goalsSignal(),
  });
  if (options?.notifySync === true) {
    for (const listener of goalsChangeListeners) {
      listener();
    }
  }
}

/**
 * Ensures goals are loaded from localStorage, seeding a sensible default goal
 * on first run if none exist yet.
 */
export function ensureGoalsInitialized(
  seedContext?: CaptureTestContext,
): LocalGoal[] {
  if (initialized) {
    return goalsSignal();
  }
  initialized = true;

  const persisted = readPersistedState();
  if (persisted !== null) {
    setGoalsSignal(persisted.goals);
    const validActive =
      persisted.activeGoalId !== null &&
      persisted.goals.some((g) => g.id === persisted.activeGoalId)
        ? persisted.activeGoalId
        : null;
    setActiveGoalIdSignal(validActive);
    goalsUpdatedAt =
      persisted.updatedAt ??
      persisted.goals.reduce((max, g) => Math.max(max, g.createdAt), 1);
    return persisted.goals;
  }

  const seed = createSeedGoal(seedContext);
  goalsUpdatedAt = 0;
  setGoalsSignal([seed]);
  setActiveGoalIdSignal(seed.id);
  persistCurrent();
  return [seed];
}

export function getGoals(): LocalGoal[] {
  ensureGoalsInitialized();
  return goalsSignal();
}

export function getActiveGoalId(): string | null {
  ensureGoalsInitialized();
  return activeGoalIdSignal();
}

export function getActiveGoal(): LocalGoal | null {
  const id = getActiveGoalId();
  if (id === null) return null;
  return getGoals().find((g) => g.id === id) ?? null;
}

export function setActiveGoalId(id: string | null): void {
  ensureGoalsInitialized();
  if (id !== null && !goalsSignal().some((g) => g.id === id)) {
    return;
  }
  setActiveGoalIdSignal(id);
  persistCurrent({ touchUpdatedAt: true, notifySync: true });
}

function sanitizeGoalInput(input: GoalInput): GoalInput {
  const mode = input.mode.trim() || "words";
  const rawMode2 =
    typeof input.mode2 === "string" ? input.mode2.trim() : input.mode2;
  const numericMode2 =
    typeof rawMode2 === "string" && /^\d+$/.test(rawMode2)
      ? Number(rawMode2)
      : rawMode2;
  const mode2 =
    numericMode2 === "" ||
    (typeof numericMode2 === "number" && !Number.isFinite(numericMode2))
      ? mode === "time"
        ? 15
        : 10
      : numericMode2;
  const language = input.language.trim() || "english";
  const kind: GoalKind = input.kind === "sustained" ? "sustained" : "peak";
  const targetWpm =
    input.targetWpm !== undefined &&
    Number.isFinite(input.targetWpm) &&
    input.targetWpm > 0
      ? Math.round(input.targetWpm)
      : undefined;
  const punctuation = Boolean(input.punctuation);
  const numbers = Boolean(input.numbers);
  const layout = normalizeLayoutName(input.layout);
  const label =
    input.label.trim() ||
    buildDefaultGoalLabel({
      mode,
      mode2,
      language,
      targetWpm,
      kind,
      punctuation,
      numbers,
    });

  const clean: GoalInput = {
    label,
    mode,
    mode2,
    language,
    punctuation,
    numbers,
    layout,
    kind,
  };
  if (targetWpm !== undefined) clean.targetWpm = targetWpm;
  if (input.wordlistHash !== undefined && input.wordlistHash.trim() !== "") {
    clean.wordlistHash = input.wordlistHash.trim();
  }
  return clean;
}

export function createGoal(
  input: GoalInput,
  options?: { activate?: boolean },
): LocalGoal {
  ensureGoalsInitialized();
  const clean = sanitizeGoalInput(input);
  const created: LocalGoal = {
    id: `goal_${generateUlid()}`,
    ...clean,
    createdAt: Date.now(),
  };
  setGoalsSignal((prev) => [...prev, created]);
  if (options?.activate !== false) {
    setActiveGoalIdSignal(created.id);
  }
  persistCurrent({ touchUpdatedAt: true, notifySync: true });
  return created;
}

export function updateGoal(
  id: string,
  patch: Partial<GoalInput>,
): LocalGoal | null {
  ensureGoalsInitialized();
  const existing = goalsSignal().find((g) => g.id === id);
  if (existing === undefined) return null;

  const merged = sanitizeGoalInput({
    label: patch.label ?? existing.label,
    mode: patch.mode ?? existing.mode,
    mode2: patch.mode2 ?? existing.mode2,
    language: patch.language ?? existing.language,
    punctuation: patch.punctuation ?? existing.punctuation,
    numbers: patch.numbers ?? existing.numbers,
    layout: patch.layout ?? existing.layout,
    targetWpm: "targetWpm" in patch ? patch.targetWpm : existing.targetWpm,
    kind: patch.kind ?? existing.kind,
    wordlistHash:
      "wordlistHash" in patch ? patch.wordlistHash : existing.wordlistHash,
  });

  const updated: LocalGoal = {
    id: existing.id,
    ...merged,
    createdAt: existing.createdAt,
  };

  setGoalsSignal((prev) => prev.map((g) => (g.id === id ? updated : g)));
  persistCurrent({ touchUpdatedAt: true, notifySync: true });
  return updated;
}

export function deleteGoal(id: string): boolean {
  ensureGoalsInitialized();
  const existing = goalsSignal();
  const next = existing.filter((g) => g.id !== id);
  if (next.length === existing.length) return false;

  setGoalsSignal(next);
  if (activeGoalIdSignal() === id) {
    setActiveGoalIdSignal(next[0]?.id ?? null);
  }
  persistCurrent({ touchUpdatedAt: true, notifySync: true });
  return true;
}

/** Strips UI-only properties to produce a strict @monkeytype/analysis GoalSpec. */
export function toGoalSpec(goal: LocalGoal): GoalSpec {
  const spec: GoalSpec = {
    id: goal.id,
    mode: goal.mode,
    mode2: goal.mode2,
    language: goal.language,
    kind: goal.kind,
  };
  if (goal.wordlistHash !== undefined) spec.wordlistHash = goal.wordlistHash;
  if (goal.punctuation !== undefined) spec.punctuation = goal.punctuation;
  if (goal.numbers !== undefined) spec.numbers = goal.numbers;
  if (goal.layout !== undefined) spec.layout = goal.layout;
  if (goal.targetWpm !== undefined) spec.targetWpm = goal.targetWpm;
  return spec;
}

export function goalMatchesTestContext(
  goal: Pick<
    GoalSpec,
    "mode" | "mode2" | "language" | "punctuation" | "numbers"
  >,
  ctx: CaptureTestContext,
): boolean {
  return (
    goal.mode === ctx.mode &&
    String(goal.mode2) === String(ctx.mode2) &&
    goal.language === ctx.language &&
    Boolean(goal.punctuation) === Boolean(ctx.punctuation) &&
    Boolean(goal.numbers) === Boolean(ctx.numbers)
  );
}

/**
 * Resolves the GoalSpec attached to a captured RawLogV1_1:
 * 1. If the currently active goal matches the test settings, tag with it.
 * 2. Else if any saved goal matches the test settings, tag with that goal.
 * 3. Else construct a valid GoalSpec reflecting the actual test settings.
 */
export function resolveGoalForCapture(ctx: CaptureTestContext): GoalSpec {
  const goals = ensureGoalsInitialized(ctx);
  const activeId = activeGoalIdSignal();
  if (activeId !== null) {
    const active = goals.find((g) => g.id === activeId);
    if (active !== undefined && goalMatchesTestContext(active, ctx)) {
      return toGoalSpec(active);
    }
  }

  const matched = goals.find((g) => goalMatchesTestContext(g, ctx));
  if (matched !== undefined) {
    return toGoalSpec(matched);
  }

  const fallbackMode = ctx.mode || "words";
  const fallbackMode2 =
    ctx.mode2 === "" || ctx.mode2 === undefined
      ? fallbackMode === "time"
        ? 15
        : 10
      : ctx.mode2;
  const fallbackLanguage = ctx.language || "english";

  return {
    mode: fallbackMode,
    mode2: fallbackMode2,
    language: fallbackLanguage,
    punctuation: Boolean(ctx.punctuation),
    numbers: Boolean(ctx.numbers),
    layout: normalizeLayoutName(ctx.layout),
    kind: inferGoalKind(fallbackMode, fallbackMode2),
  };
}

function fromSyncedGoal(goal: SyncedGoal): LocalGoal {
  const sanitized = sanitizeGoalInput({
    label: goal.label ?? "",
    mode: goal.mode,
    mode2: goal.mode2,
    language: goal.language,
    punctuation: goal.punctuation,
    numbers: goal.numbers,
    layout: goal.layout,
    targetWpm: goal.targetWpm,
    kind: goal.kind,
    wordlistHash: goal.wordlistHash,
  });
  return {
    id: goal.id ?? `goal_${generateUlid()}`,
    ...sanitized,
    createdAt: goal.createdAt ?? Date.now(),
  };
}

/** Returns the current goals payload for cloud sync (updatedAt === 0 means auto-seeded default). */
export function getGoalsSyncPayload(): KeystrokeLogGoalsPayload {
  ensureGoalsInitialized();
  return {
    updatedAt: goalsUpdatedAt,
    activeGoalId: activeGoalIdSignal(),
    goals: goalsSignal().map((g) => ({ ...g })),
  };
}

/** Applies a cloud-synced goals payload locally without re-triggering a cloud push. */
export function applySyncedGoals(payload: KeystrokeLogGoalsPayload): void {
  ensureGoalsInitialized();
  const converted = payload.goals.map(fromSyncedGoal);
  const nextActive =
    payload.activeGoalId !== undefined &&
    payload.activeGoalId !== null &&
    converted.some((g) => g.id === payload.activeGoalId)
      ? payload.activeGoalId
      : (converted[0]?.id ?? null);
  goalsUpdatedAt = payload.updatedAt;
  setGoalsSignal(converted);
  setActiveGoalIdSignal(nextActive);
  persistCurrent();
}

/** Subscribes to local user-initiated goal edits for cloud sync. */
export function subscribeGoalsChanged(listener: () => void): () => void {
  goalsChangeListeners.add(listener);
  return () => {
    goalsChangeListeners.delete(listener);
  };
}

/** Test-only helper to reset localStorage and in-memory signals. */
export function resetGoalsStoreForTesting(): void {
  initialized = false;
  goalsUpdatedAt = 0;
  goalsChangeListeners.clear();
  setGoalsSignal([]);
  setActiveGoalIdSignal(null);
  if (typeof window !== "undefined") {
    const storage = window.localStorage as Storage | undefined;
    storage?.removeItem(GOALS_STORAGE_KEY);
  }
}
