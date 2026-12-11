import { Link } from "@tanstack/solid-router";
import { JSXElement, Show } from "solid-js";

import { getIsScreenshotting } from "../../../states/core";
import { isFocusMode } from "../../../states/test";
import * as LocalResults from "../../../test/engine/local-results";
import { cn } from "../../../utils/cn";
import { Fa } from "../../common/Fa";
import { isLoadingShown } from "../../core/PageSwitcher";
import { Logo } from "./Logo";
import { Nav } from "./Nav";

export function Header(): JSXElement {
  return (
    <header
      class={cn("flex place-items-center gap-2", {
        "opacity-0": getIsScreenshotting(),
      })}
      data-ui-element="header"
      data-focused={isFocusMode() ? "" : undefined}
      inert={isLoadingShown()}
    >
      <Logo />
      <Streak />
      <Nav />
    </header>
  );
}

/** Days in a row with at least one test, from the local results history. */
function Streak(): JSXElement {
  const days = (): number => LocalResults.currentStreak(LocalResults.results());
  return (
    <Show when={days() > 0}>
      <Link
        to="/history"
        class={cn(
          "flex items-center gap-1 text-sub transition-colors duration-125 hover:text-text",
          { "text-transparent": isFocusMode() },
        )}
        title={`${days()} day streak`}
        data-ui-element="streak"
      >
        <Fa icon="fa-fire" class="text-main" />
        {days()}
      </Link>
    </Show>
  );
}
