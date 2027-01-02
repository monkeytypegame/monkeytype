// The ai slop funbox: praise bubbles that float up from the caret and fade
// away, one per completed word. Pure decoration: the text is random, the
// positioning is fixed at the caret's spot, and removal is timer-based (the
// global reduced-motion rule kills the animation, so animationend can't be
// relied on).
import { randomIntFromRange } from "@monkeytype/util/numbers";
import { randomElementFromArray } from "../utils/arrays";

const phrases = [
  "awesome",
  "ultra kill",
  "keep it up",
  "amazing",
  "incredible",
  "unstoppable",
  "peak performance",
  "no notes",
  "10/10",
  "gigachad",
  "certified banger",
  "slop-tacular",
  "no cap",
  "sheesh",
  "slay",
  "aura",
  "W",
  "bussin",
  "sigma",
  "glazing",
  "not the mid typing",
  "typemaxxing",
  "tribe when",
  "monke",
  "bruh",
  "cap",
  "any% speedrun",
  "it's giving",
  "ate",
  "aura farming",
  "mewing",
  "fanum tax",
  "based",
  "goated",
  "W in the chat",
  "touch grass",
  "main character",
  "down bad",
  "L + ratio",
  "certified W",
  "peak fiction",
  "very premium",
  "hallucinating excellence",
  "monkey mode",
  "ape energy",
  "PB incoming",
];

/** how long a bubble lives, must match the CSS animation */
const LIFETIME_MS = 1000;

export function spawnMotivationalBubble(): void {
  if (!document.body.classList.contains("aismode")) return;

  const caret = document.querySelector<HTMLElement>(
    '[data-ui-element="caret"]',
  );
  if (caret === null) return;

  // the bubble sits above the word the caret is in, not over its letters
  const word = caret.closest<HTMLElement>('[data-ui-element="word"]') ?? caret;
  const rect = caret.getBoundingClientRect();
  const wordTop = word.getBoundingClientRect().top;

  const bubble = document.createElement("div");
  bubble.className = "ai-slop-bubble";
  bubble.textContent = randomElementFromArray(phrases);

  // a little jitter so they don't stack in a line
  bubble.style.left = `${rect.left + rect.width / 2 + randomIntFromRange(-24, 24)}px`;

  document.body.appendChild(bubble);
  bubble.style.top = `${wordTop - bubble.offsetHeight - 8}px`;
  window.setTimeout(() => bubble.remove(), LIFETIME_MS + 100);
}
