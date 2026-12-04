import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  applySyncedGoals,
  buildGoalInputFromTestContext,
  createGoal,
  deleteGoal,
  ensureGoalsInitialized,
  getActiveGoal,
  getActiveGoalId,
  getGoals,
  getGoalsSyncPayload,
  resetGoalsStoreForTesting,
  resolveGoalForCapture,
  setActiveGoalId,
  subscribeGoalsChanged,
  toGoalSpec,
  updateGoal,
} from "../../src/ts/analysis/goals";

describe("analysis/goals", () => {
  beforeEach(() => {
    resetGoalsStoreForTesting();
  });

  afterEach(() => {
    resetGoalsStoreForTesting();
  });

  it("seeds a sensible default goal on first run", () => {
    const goals = ensureGoalsInitialized({
      mode: "words",
      mode2: 10,
      language: "english",
      punctuation: false,
      numbers: false,
      layout: "default",
    });

    expect(goals).toHaveLength(1);
    expect(goals[0]?.mode).toBe("words");
    expect(goals[0]?.mode2).toBe(10);
    expect(goals[0]?.language).toBe("english");
    expect(goals[0]?.kind).toBe("peak");
    expect(goals[0]?.layout).toBe("qwerty");
    expect(getActiveGoalId()).toBe(goals[0]?.id);
  });

  it("supports creating, editing, switching, and deleting multiple goals", () => {
    ensureGoalsInitialized();

    const gPeak = createGoal({
      label: "10w English — 300 WPM Peak PB",
      mode: "words",
      mode2: 10,
      language: "english",
      targetWpm: 300,
      kind: "peak",
    });
    const gSustained = createGoal({
      label: "60s English — 250 WPM Sustained",
      mode: "time",
      mode2: 60,
      language: "english",
      targetWpm: 250,
      kind: "sustained",
    });

    expect(getGoals().length).toBe(3);
    expect(getActiveGoal()?.id).toBe(gSustained.id);

    setActiveGoalId(gPeak.id);
    expect(getActiveGoal()?.targetWpm).toBe(300);

    // Edit goal
    const updated = updateGoal(gPeak.id, {
      targetWpm: 310,
      label: "10w English — 310 WPM Peak PB",
    });
    expect(updated?.targetWpm).toBe(310);
    expect(getActiveGoal()?.label).toBe("10w English — 310 WPM Peak PB");

    // Switch to "All logs" (null)
    setActiveGoalId(null);
    expect(getActiveGoalId()).toBeNull();
    expect(getActiveGoal()).toBeNull();

    // Delete goal
    setActiveGoalId(gPeak.id);
    expect(deleteGoal(gPeak.id)).toBe(true);
    expect(getGoals().some((g) => g.id === gPeak.id)).toBe(false);
    expect(getActiveGoalId()).not.toBe(gPeak.id);
  });

  it("builds goal inputs from current test settings and tags captured logs accurately", () => {
    const input60s = buildGoalInputFromTestContext({
      mode: "time",
      mode2: 60,
      language: "english_1k",
      punctuation: true,
      numbers: false,
      layout: "default",
    });
    expect(input60s.kind).toBe("sustained");
    expect(input60s.layout).toBe("qwerty");
    expect(input60s.label).toContain("60s");
    expect(input60s.label).toContain("English 1k");

    const saved = createGoal(input60s);

    // Matching test context tags with saved goal id
    const matched = resolveGoalForCapture({
      mode: "time",
      mode2: 60,
      language: "english_1k",
      punctuation: true,
      numbers: false,
      layout: "default",
    });
    expect(matched.id).toBe(saved.id);
    expect(matched.kind).toBe("sustained");
    expect("label" in matched).toBe(false);

    // Unmatched test context produces a valid GoalSpec without a mismatched id
    const unmatched = resolveGoalForCapture({
      mode: "words",
      mode2: 25,
      language: "spanish",
      punctuation: false,
      numbers: false,
      layout: "default",
    });
    expect(unmatched.id).toBeUndefined();
    expect(unmatched.mode).toBe("words");
    expect(unmatched.mode2).toBe(25);
    expect(unmatched.language).toBe("spanish");

    // toGoalSpec strips UI-only fields
    const spec = toGoalSpec(saved);
    expect(spec.id).toBe(saved.id);
    expect("label" in spec).toBe(false);
    expect("createdAt" in spec).toBe(false);
  });

  it("tracks updatedAt for cloud sync and applies remote goals without echoing change notifications", () => {
    ensureGoalsInitialized();
    expect(getGoalsSyncPayload().updatedAt).toBe(0);

    let notifications = 0;
    const unsubscribe = subscribeGoalsChanged(() => {
      notifications += 1;
    });

    createGoal({
      label: "Local Goal",
      mode: "words",
      mode2: 10,
      language: "english",
      kind: "peak",
    });
    expect(notifications).toBe(1);
    expect(getGoalsSyncPayload().updatedAt).toBeGreaterThan(0);

    // Applying synced remote goals reconstructs missing labels and does NOT re-trigger notifications.
    applySyncedGoals({
      updatedAt: 9999999999999,
      activeGoalId: "goal_remote",
      goals: [
        {
          id: "goal_remote",
          mode: "time",
          mode2: 60,
          language: "english",
          targetWpm: 220,
          kind: "sustained",
        },
      ],
    });
    expect(notifications).toBe(1);
    expect(getActiveGoal()?.id).toBe("goal_remote");
    expect(getActiveGoal()?.label).toContain("60s English");
    expect(getGoalsSyncPayload().updatedAt).toBe(9999999999999);
    unsubscribe();
  });
});
