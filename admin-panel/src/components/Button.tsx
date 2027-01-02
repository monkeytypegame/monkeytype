import { Button as SiteButton } from "@frontend/components/common/Button";
import { cn } from "@frontend/utils/cn";
import { JSXElement } from "solid-js";

/** The site's button, but wider: 8px above and below, 16px left and right. */
export const Button = ((props: {
  variant?: "text" | "button";
  class?: string;
}): JSXElement => (
  <SiteButton
    {...(props as Parameters<typeof SiteButton>[0])}
    class={cn(props.variant !== "text" && "px-[1em]", props.class)}
  />
)) as typeof SiteButton;
