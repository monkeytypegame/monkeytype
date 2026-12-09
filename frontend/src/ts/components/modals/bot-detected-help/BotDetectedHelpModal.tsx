import { createMemo, createSignal, JSXElement, Show } from "solid-js";
import { z } from "zod";

import { createLocalStorageSignal } from "../../../hooks/createLocalStorageSignal";
import { hideModal } from "../../../states/modals";
import { AnimatedModal } from "../../common/AnimatedModal";
import { Button } from "../../common/Button";
import { botDetectedHelpQuestions, BotDetectedHelpPlatform } from "./questions";

/**
 * Walks someone through the setups that make the anticheat flag their results.
 *
 * A "no" rules a question out and asks the next one. A "yes" shows the fix, and
 * the question is ruled out either way — so the ruled-out list, kept in
 * localStorage, is where the questionnaire picks up the next time the anticheat
 * flags them.
 */
export function BotDetectedHelpModal(): JSXElement {
  const [ruledOutIds, setRuledOutIds] = createLocalStorageSignal({
    key: "botDetectedHelpRuledOut",
    schema: z.array(z.string()),
    fallback: [],
  });

  /** the question whose fix is on screen; null while a question is being asked */
  const [fixingId, setFixingId] = createSignal<string | null>(null);

  /** the questions that apply to this platform, in the order they are asked */
  const applicable = createMemo(() =>
    botDetectedHelpQuestions.filter(
      (question) =>
        question.platform === undefined ||
        question.platform === currentPlatform(),
    ),
  );

  /** the question whose fix is on screen */
  const fixing = createMemo(() =>
    applicable().find((question) => question.id === fixingId()),
  );

  /** the first question not ruled out yet */
  const asked = createMemo(() =>
    fixing() === undefined
      ? applicable().find((question) => !ruledOutIds().includes(question.id))
      : undefined,
  );

  const ruleOut = (id: string): void => {
    setRuledOutIds((ids) => [...new Set([...ids, id])]);
  };

  return (
    <AnimatedModal
      id="BotDetectedHelp"
      title="Bot detected help"
      modalClass="max-w-lg"
      beforeShow={() => {
        setFixingId(null);
      }}
    >
      <Show when={fixing()}>
        {(question) => (
          <div class="grid gap-4">
            {/* the steps are a line each, so the newlines are kept and the
                indentation of the source is not */}
            <div class="whitespace-pre-line text-sub">
              {trimLines(question().instructions)}
            </div>
            <div class="grid grid-cols-2 gap-2">
              <Button
                variant="button"
                text="this fixed it"
                onClick={() => {
                  ruleOut(question().id);
                  hideModal("BotDetectedHelp");
                }}
              />
              <Button
                variant="button"
                text="still happening"
                onClick={() => {
                  ruleOut(question().id);
                  setFixingId(null);
                }}
              />
            </div>
          </div>
        )}
      </Show>

      <Show when={asked()}>
        {(question) => (
          <div class="grid gap-4">
            <div class="text-lg">{question().title}</div>
            <div class="grid grid-cols-2 gap-2">
              <Button
                variant="button"
                text="yes"
                onClick={() => setFixingId(question().id)}
              />
              <Button
                variant="button"
                text="no"
                onClick={() => ruleOut(question().id)}
              />
            </div>
          </div>
        )}
      </Show>

      <Show when={fixing() === undefined && asked() === undefined}>
        <div class="grid gap-4">
          <div class="text-sub">
            You found a new problem. Please tell us about your setup:
          </div>
          <div class="grid grid-cols-2 gap-2">
            <Button
              variant="button"
              text="email"
              fa={{ icon: "fa-envelope", fixedWidth: true }}
              href="mailto:contact@monkeytype.com?subject=[BotDetected]"
            />
            <Button
              variant="button"
              text="discord"
              fa={{ icon: "fa-discord", variant: "brand", fixedWidth: true }}
              href={BUGS_AND_SUPPORT_CHANNEL}
            />
          </div>
          <Button
            variant="button"
            text="start over"
            onClick={() => setRuledOutIds([])}
          />
        </div>
      </Show>
    </AnimatedModal>
  );
}

/** The instructions line by line, without the indentation of the source. */
function trimLines(instructions: string): string {
  return instructions
    .split("\n")
    .map((line) => line.trim())
    .join("\n")
    .trim();
}

/** #bugs-and-support on the monkeytype discord */
const BUGS_AND_SUPPORT_CHANNEL =
  "https://discord.com/channels/713194177403420752/713195115275091969";

/** The platform this browser is on, for the questions that only apply to one. */
function currentPlatform(): BotDetectedHelpPlatform | undefined {
  const userAgent = navigator.userAgent;

  // Android user agents also say "Linux", so check mobile first
  if (/Android|iPhone|iPad|iPod/i.test(userAgent)) return "mobile";
  if (/Linux/i.test(userAgent)) return "linux";
  if (/Macintosh/i.test(userAgent)) return "macos";
  if (/Windows/i.test(userAgent)) return "windows";

  return undefined;
}
