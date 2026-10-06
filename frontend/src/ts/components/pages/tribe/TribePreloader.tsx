import { JSXElement, Show } from "solid-js";

import { preloader } from "../../../states/tribe";
import { init } from "../../../tribe/tribe";
import { Button } from "../../common/Button";
import { Fa } from "../../common/Fa";

export function TribePreloader(): JSXElement {
  return (
    <div class="grid grid-rows-[2rem_auto_auto_1.8rem] justify-center justify-items-center gap-4">
      <div class="text-[2rem] text-main">
        <Fa icon={preloader.icon} spin={preloader.spin} fixedWidth />
      </div>
      <div class="text-center whitespace-pre-line">{preloader.text}</div>
      <div class="text-[0.75em] text-sub">{preloader.subtext}</div>
      <Show when={preloader.showReconnectButton}>
        <Button class="w-40" text="Reconnect" onClick={() => void init()} />
      </Show>
    </div>
  );
}
