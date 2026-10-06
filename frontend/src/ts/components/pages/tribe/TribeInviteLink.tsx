import { JSXElement } from "solid-js";

import {
  showErrorNotification,
  showSuccessNotification,
} from "../../../states/notifications";
import { getRoom } from "../../../states/tribe";
import { cn } from "../../../utils/cn";
import { Button } from "../../common/Button";

async function copy(text: string, what: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(text);
    showSuccessNotification(`${what} copied`);
  } catch (e) {
    showErrorNotification(`Could not copy to clipboard: ${String(e)}`);
  }
}

export function TribeInviteLink(props: { class?: string }): JSXElement {
  const code = (): string => getRoom()?.id ?? "";
  const link = (): string => `${location.origin}/tribe/${code()}`;

  return (
    <div class={cn("grid justify-center text-center text-sub", props.class)}>
      <div class="leading-4">room code</div>
      {/* the code is hex, so it doubles as a color on hover */}
      <Button
        variant="text"
        class="px-[0.25em] py-[0.1em] text-[2rem] leading-8 text-main"
        text={code()}
        balloon={{ text: "Click to copy", position: "up" }}
        onMouseEnter={(e) => {
          (e.currentTarget as HTMLElement).style.color = `#${code()}`;
        }}
        onMouseLeave={(e) => {
          (e.currentTarget as HTMLElement).style.color = "";
        }}
        onClick={() => void copy(code(), "Code")}
      />
      <Button
        variant="text"
        class="p-0 text-xs"
        text={link()}
        onClick={() => void copy(link(), "Link")}
      />
    </div>
  );
}
