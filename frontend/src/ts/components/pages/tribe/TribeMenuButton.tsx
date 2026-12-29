import { JSXElement } from "solid-js";

import { FaSolidIcon } from "../../../types/font-awesome";
import { cn } from "../../../utils/cn";
import { Button } from "../../common/Button";
import { Fa } from "../../common/Fa";

/** A large button: an icon, a text and a line about it. */
export function TribeMenuButton(props: {
  icon: FaSolidIcon;
  text: string;
  subtext: string;
  disabled?: boolean;
  onClick: () => void;
  class?: string;
}): JSXElement {
  return (
    <Button
      class={cn("grid h-full content-center gap-1 p-4", props.class)}
      disabled={props.disabled}
      onClick={() => props.onClick()}
    >
      <div class="text-em-2xl leading-6">
        <Fa icon={props.icon} />
      </div>
      <div>{props.text}</div>
      <div class="text-em-xs leading-3 opacity-50">{props.subtext}</div>
    </Button>
  );
}
