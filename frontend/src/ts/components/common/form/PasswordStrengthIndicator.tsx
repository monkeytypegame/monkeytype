import { For, JSXElement, Show } from "solid-js";

import { cn } from "../../../utils/cn";

export type PasswordStrengthLevel = "weak" | "moderate" | "strong";

export type PasswordStrengthChecks = {
  minLength: boolean;
  maxLength: boolean;
  uppercase: boolean;
  number: boolean;
  special: boolean;
};

export type PasswordStrengthResult = {
  label: PasswordStrengthLevel;
  score: 0 | 1 | 2 | 3;
  checks: PasswordStrengthChecks;
  unmetHints: string[];
};

// Matches packages/schemas/src/users.ts (NewPasswordSchema)
const MIN_PASSWORD_LENGTH = 8;
const MAX_PASSWORD_LENGTH = 64;
const UPPERCASE_REGEX = /[A-Z]/;
const NUMBER_REGEX = /[\d]/;
const SPECIAL_CHAR_REGEX = /[!@#$%^&*()_+\-=[\]{};':"\\|,.<>/?]/;

/**
 * Evaluates a signup password against Monkeytype's NewPasswordSchema rules
 * and computes a 3-tier strength score (`weak`, `moderate`, `strong`).
 */
function evaluatePasswordStrength(password: string): PasswordStrengthResult {
  const checks: PasswordStrengthChecks = {
    minLength: password.length >= MIN_PASSWORD_LENGTH,
    maxLength: password.length <= MAX_PASSWORD_LENGTH,
    uppercase: UPPERCASE_REGEX.test(password),
    number: NUMBER_REGEX.test(password),
    special: SPECIAL_CHAR_REGEX.test(password),
  };

  const unmetHints: string[] = [];
  if (!checks.minLength) unmetHints.push("8+ characters");
  if (!checks.maxLength) unmetHints.push("max 64 characters");
  if (!checks.uppercase) unmetHints.push("1 uppercase");
  if (!checks.number) unmetHints.push("1 number");
  if (!checks.special) unmetHints.push("1 special character");

  if (password.length === 0) {
    return {
      label: "weak",
      score: 0,
      checks,
      unmetHints,
    };
  }

  const classCount =
    Number(checks.uppercase) + Number(checks.number) + Number(checks.special);

  let score: 1 | 2 | 3 = 1;
  let label: PasswordStrengthLevel = "weak";

  if (checks.minLength && checks.maxLength) {
    if (classCount === 3) {
      score = 3;
      label = "strong";
    } else if (classCount >= 1) {
      score = 2;
      label = "moderate";
    }
  }

  return {
    label,
    score,
    checks,
    unmetHints,
  };
}

const SEGMENTS = [1, 2, 3] as const;

/**
 * Displays real-time password strength feedback (meter bar, label, and unmet
 * schema requirements) underneath the signup password input.
 */
export function PasswordStrengthIndicator(props: {
  password: string;
  visible?: boolean;
  class?: string;
}): JSXElement {
  const strength = () => evaluatePasswordStrength(props.password);
  const hasInput = () => props.password.length > 0;
  const isShown = () => props.visible ?? hasInput();

  const activeSegmentClass = () => {
    const score = strength().score;
    if (score === 3) return "bg-main";
    if (score === 2) return "bg-text";
    return "bg-error";
  };

  const labelClass = () => {
    const score = strength().score;
    if (score === 3) return "text-main";
    if (score === 2) return "text-text";
    if (score === 1) return "text-error";
    return "text-sub";
  };

  return (
    <Show when={isShown()}>
      <div
        class={cn("flex flex-col gap-1 px-0.5 text-xs", props.class)}
        aria-live="polite"
      >
        <div class="flex items-center justify-between gap-2">
          <span class="text-sub">password strength</span>
          <span class={cn("font-semibold", labelClass())}>
            {strength().label}
          </span>
        </div>
        <div
          class="grid grid-cols-3 gap-1"
          aria-hidden="true"
          data-strength-score={strength().score}
        >
          <For each={SEGMENTS}>
            {(segment) => (
              <div
                class={cn(
                  "h-1 rounded-full transition-colors duration-125",
                  strength().score >= segment
                    ? activeSegmentClass()
                    : "bg-sub-alt",
                )}
              ></div>
            )}
          </For>
        </div>
        <Show
          when={strength().unmetHints.length > 0}
          fallback={<div class="text-main">all password requirements met</div>}
        >
          <div class="text-sub">needs: {strength().unmetHints.join(", ")}</div>
        </Show>
      </div>
    </Show>
  );
}

export const __testing = {
  evaluatePasswordStrength,
};
