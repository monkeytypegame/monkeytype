import { cleanup, render, screen } from "@solidjs/testing-library";
import { createSignal } from "solid-js";
import { afterEach, describe, expect, it } from "vitest";

import {
  __testing,
  PasswordStrengthIndicator,
} from "../../../../src/ts/components/common/form/PasswordStrengthIndicator";

const { evaluatePasswordStrength } = __testing;

describe("evaluatePasswordStrength", () => {
  it("treats empty passwords as score 0 weak with all unmet hints", () => {
    const res = evaluatePasswordStrength("");
    expect(res.score).toBe(0);
    expect(res.label).toBe("weak");
    expect(res.unmetHints).toEqual([
      "8+ characters",
      "1 uppercase",
      "1 number",
      "1 special character",
    ]);
  });

  it("keeps short passwords weak even when all character classes are present", () => {
    const res = evaluatePasswordStrength("Ab1!xyz");
    expect(res.score).toBe(1);
    expect(res.label).toBe("weak");
    expect(res.checks.minLength).toBe(false);
    expect(res.unmetHints).toEqual(["8+ characters"]);
  });

  it("rates 8+ char lowercase-only passwords as weak", () => {
    const res = evaluatePasswordStrength("abcdefgh");
    expect(res.score).toBe(1);
    expect(res.label).toBe("weak");
    expect(res.unmetHints).toEqual([
      "1 uppercase",
      "1 number",
      "1 special character",
    ]);
  });

  it("rates 8+ char passwords missing 1 or 2 character classes as moderate", () => {
    const oneClass = evaluatePasswordStrength("Abcdefgh");
    expect(oneClass.score).toBe(2);
    expect(oneClass.label).toBe("moderate");
    expect(oneClass.unmetHints).toEqual(["1 number", "1 special character"]);

    const twoClasses = evaluatePasswordStrength("Abcdefg1");
    expect(twoClasses.score).toBe(2);
    expect(twoClasses.label).toBe("moderate");
    expect(twoClasses.unmetHints).toEqual(["1 special character"]);
  });

  it("rates passwords satisfying all NewPasswordSchema rules as strong", () => {
    const res = evaluatePasswordStrength("Abcdefg1!");
    expect(res.score).toBe(3);
    expect(res.label).toBe("strong");
    expect(res.unmetHints).toEqual([]);
    expect(res.checks).toEqual({
      minLength: true,
      maxLength: true,
      uppercase: true,
      number: true,
      special: true,
    });
  });

  it("rejects passwords exceeding 64 characters as weak", () => {
    const tooLong = `A1!${"a".repeat(62)}`;
    expect(tooLong.length).toBe(65);
    const res = evaluatePasswordStrength(tooLong);
    expect(res.score).toBe(1);
    expect(res.label).toBe("weak");
    expect(res.checks.maxLength).toBe(false);
    expect(res.unmetHints).toEqual(["max 64 characters"]);
  });
});

describe("PasswordStrengthIndicator", () => {
  afterEach(() => {
    cleanup();
  });

  it("stays hidden when password is empty unless visible=true", () => {
    const hidden = render(() => <PasswordStrengthIndicator password="" />);
    expect(hidden.container.textContent).toBe("");
    cleanup();

    render(() => <PasswordStrengthIndicator password="" visible={true} />);
    expect(screen.getByText("weak")).toBeInTheDocument();
  });

  it("updates label, segment meter, and requirement hints reactively", () => {
    const [password, setPassword] = createSignal("abc");
    const { container } = render(() => (
      <PasswordStrengthIndicator password={password()} />
    ));

    const region = container.querySelector('[aria-live="polite"]');
    expect(region).not.toBeNull();

    expect(screen.getByText("weak")).toBeInTheDocument();
    expect(container.querySelector('[data-strength-score="1"]')).not.toBeNull();
    expect(
      screen.getByText(
        "needs: 8+ characters, 1 uppercase, 1 number, 1 special character",
      ),
    ).toBeInTheDocument();

    setPassword("Abcdefg1");
    expect(screen.getByText("moderate")).toBeInTheDocument();
    expect(container.querySelector('[data-strength-score="2"]')).not.toBeNull();
    expect(screen.getByText("needs: 1 special character")).toBeInTheDocument();

    setPassword("Abcdefg1!");
    expect(screen.getByText("strong")).toBeInTheDocument();
    expect(container.querySelector('[data-strength-score="3"]')).not.toBeNull();
    expect(
      screen.getByText("all password requirements met"),
    ).toBeInTheDocument();
  });
});
