import type { TribeCarets } from "@monkeytype/schemas/configs";

import { createEffect, JSXElement, on, onMount, Show } from "solid-js";

import type { TribeCaret } from "../../../states/tribe";

import { cn } from "../../../utils/cn";
import { DiscordAvatar } from "../../common/DiscordAvatar";
import { CaretElement } from "./CaretElement";

// a mistake's flash: half error, half the caret's own color
const FLASH_COLOR =
  "color-mix(in oklab, var(--error-color) 50%, var(--sub-alt-color))";

/**
 * Another tribe player's caret, labelled below it as `labels` says
 * (tribeCarets): their name, their discord avatar (a fallback icon without
 * one), both, or neither. Words' layout moves it through its ref, to the
 * player's progress.
 */
export function TribeCaretElement(props: {
  caret: TribeCaret | undefined;
  labels: TribeCarets;
  register?: (el: HTMLElement) => void;
}): JSXElement {
  let ref: HTMLDivElement | undefined;
  onMount(() => {
    if (ref !== undefined) props.register?.(ref);
  });

  const error = (): boolean => props.caret?.error === true;

  // each mistake the player makes flashes the caret in the error color
  createEffect(
    on(
      () => props.caret?.mistakes ?? 0,
      (mistakes, before) => {
        if (before === undefined || mistakes <= before) return;
        const timing = { duration: 250, easing: "ease-out" };
        ref?.animate(
          [{ backgroundColor: FLASH_COLOR, opacity: 1 }, {}],
          timing,
        );
        // its name tag and avatar pill too
        for (const pill of ref?.querySelectorAll<HTMLElement>(
          '[data-ui-element="tribeCaretName"], [data-ui-element="tribeCaretAvatar"]',
        ) ?? []) {
          pill.animate(
            [
              {
                backgroundColor: FLASH_COLOR,
                color: "var(--bg-color)",
              },
              {},
            ],
            timing,
          );
        }
      },
    ),
  );

  // players without a discord avatar get its fallback icon
  const showAvatar = (): boolean =>
    props.labels === "avatars" || props.labels === "avatarsAndNames";
  const showName = (): boolean =>
    props.labels === "on" || props.labels === "avatarsAndNames";

  // name tag and avatar pill: one look, joined when both show
  const pillClass = (): string =>
    cn("bg-sub-alt text-sub", { "bg-error text-bg": error() });

  return (
    <CaretElement
      element="tribeCaret"
      ref={(el) => (ref = el)}
      caretStyle="default"
      error={error()}
      class={cn("absolute -z-1 h-[1.2em] origin-top-left rounded bg-sub-alt", {
        "bg-error opacity-25": error(),
      })}
    >
      {/* one row below the caret, overlapping its end a little, so every mode
          shares its size and top:
          the name tag ends at the caret, the avatar centres on it. Line
          height 1.25 = the avatar's size, so tag and pill are as tall */}
      <div
        class={cn(
          "absolute top-[calc(100%-0.3em)] flex text-[0.33em] leading-[1.25] whitespace-nowrap",
          {
            // the pill is 1.75em wide (1.25em avatar + 0.25em padding)
            "right-1/2 translate-x-[0.875em]": showAvatar(),
            "right-0": !showAvatar(),
          },
        )}
      >
        <Show when={showName() || props.labels === "noNames"}>
          <div
            data-ui-element="tribeCaretName"
            class={cn(pillClass(), "rounded-half px-[0.5em] py-[0.25em]", {
              // spectating: nobody is "you", every player in text color
              "in-data-[ui-element=tribeSpectatorWords]:text-text": !error(),
              "rounded-r-none": showAvatar(),
              hidden: props.labels === "noNames",
              "pr-[0.1em]": showAvatar(),
            })}
          >
            {props.caret?.name}
          </div>
        </Show>
        <Show when={showAvatar()}>
          <div
            data-ui-element="tribeCaretAvatar"
            class={cn(pillClass(), "p-[0.25em]", {
              "rounded-full": !showName(),
              "rounded-r-full": showName(),
            })}
          >
            <DiscordAvatar
              discordId={props.caret?.discordId}
              discordAvatar={props.caret?.discordAvatar}
              fallbackIcon="user-circle"
            />
          </div>
        </Show>
      </div>
    </CaretElement>
  );
}
