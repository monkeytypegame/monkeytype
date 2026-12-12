import type { CaretStyle } from "@monkeytype/schemas/configs";

import { clsx } from "clsx";
import { JSXElement } from "solid-js";

import { getConfig } from "../../../config/store";

/**
 * A caret element (caret, pace caret, tribe caret). Words' layout moves it
 * through its ref; this renders its style class, visibility and blinking.
 */
export function CaretElement(props: {
  /** the test page's: #caret, #paceCaret */
  id?: string;
  element: "caret" | "paceCaret" | "tribeCaret";
  ref: (el: HTMLDivElement) => void;
  caretStyle: CaretStyle;
  hidden?: boolean;
  /** outlined, dev options' caret debug */
  debug?: boolean;
  /** its blink animation, the stylesheet's when undefined */
  blink?: "none" | "caretFlashHard" | "caretFlashSmooth";
  /** classes of its own: joined with clsx, not merged */
  class?: string;
  /** a data-ui-error caret (tribe: a player's error) */
  error?: boolean;
  children?: JSXElement;
}): JSXElement {
  return (
    <div
      id={props.id}
      ref={props.ref}
      data-ui-element={props.element}
      data-ui-variant={props.caretStyle}
      data-ui-error={props.error === true ? "" : undefined}
      // the style class stays for legacy theme selectors (#caret.banana)
      // not cn: tailwind-merge drops a style class like block next to hidden
      class={clsx("full-width", props.caretStyle, props.class, {
        hidden: props.hidden,
        debug: props.debug,
      })}
      style={{
        "font-size": `${getConfig.fontSize}rem`,
        "animation-name": props.blink,
      }}
    >
      {props.children}
    </div>
  );
}
