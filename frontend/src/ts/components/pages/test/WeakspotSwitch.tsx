import { JSXElement } from "solid-js";

import { getAuthState } from "../../../auth/state";
import { getConfig } from "../../../config/store";
import { navigate } from "../../../router/navigate";
import { showNoticeNotification } from "../../../states/notifications";
import { isFocusMode } from "../../../states/test";
import { toggleFunbox } from "../../../test/engine/funbox/funbox";
import { isTestFinished, isTestRestarting } from "../../../test/engine/state";
import { restartTest } from "../../../test/test-logic";
import { cn } from "../../../utils/cn";
import { buildBalloonHtmlProperties } from "../../common/Balloon";
import { Fa } from "../../common/Fa";

// the session notice is shown once per browser session
const sessionNoticeKey = "weakspotSessionNoticeShown";

function showSessionNotice(): void {
  if (sessionStorage.getItem(sessionNoticeKey) !== null) return;
  sessionStorage.setItem(sessionNoticeKey, "true");
  showNoticeNotification(
    "Your weak letters are only remembered for this session. Click here to log in and keep them across sessions and devices.",
    {
      customTitle: "Weakspot: session only",
      durationMs: 8000,
      onDismiss: (reason) => {
        if (reason === "click") void navigate({ to: "/login" });
      },
    },
  );
}

/** Turns the weakspot funbox on or off, right where the test starts. */
export function WeakspotSwitch(props: { class?: string }): JSXElement {
  const isOn = (): boolean => getConfig.funbox.includes("weakspot");
  const isSignedOut = (): boolean => getAuthState() === "signedOut";
  const isDisabled = (): boolean =>
    isFocusMode() ||
    isTestFinished() ||
    getConfig.mode === "zen" ||
    getConfig.mode === "quote";

  return (
    <button
      type="button"
      role="switch"
      aria-checked={isOn()}
      disabled={isDisabled()}
      class={cn(
        "inline-flex cursor-pointer appearance-none items-center gap-[0.5em] rounded border-0 bg-transparent leading-[1.25] text-sub transition-[color,opacity] duration-125 select-none hover:text-text",
        "focus-visible:shadow-[0_0_0_0.1rem_var(--bg-color),_0_0_0_0.2rem_var(--text-color)] focus-visible:outline-none",
        isOn() && "text-main hover:text-main",
        isDisabled() && "pointer-events-none opacity-[0.33]",
        props.class,
      )}
      {...buildBalloonHtmlProperties({
        text: isSignedOut()
          ? "practise your weakest letters (this session only)"
          : "practise your weakest letters (saved to your account)",
        position: "down",
      })}
      data-ui-element="weakspotSwitch"
      onClick={() => {
        if (isTestRestarting()) return;
        const turningOn = !isOn();
        toggleFunbox("weakspot");
        // the funbox can refuse to turn on (incompatible with another one)
        if (turningOn && isOn() && isSignedOut()) showSessionNotice();
        void restartTest();
      }}
    >
      <Fa icon="fa-bullseye" fixedWidth />
      weakspot
      <span
        aria-hidden="true"
        class={cn(
          "relative inline-block h-[1em] w-[1.8em] rounded-full transition-colors duration-125",
          isOn() ? "bg-main" : "bg-sub",
        )}
      >
        <span
          class={cn(
            "absolute top-[0.15em] left-[0.15em] h-[0.7em] w-[0.7em] rounded-full bg-sub-alt transition-transform duration-125",
            isOn() && "translate-x-[0.8em]",
          )}
        ></span>
      </span>
    </button>
  );
}
