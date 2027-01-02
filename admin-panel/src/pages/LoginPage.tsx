import { showErrorNotification } from "@frontend/states/notifications";
import { createSignal, JSXElement } from "solid-js";

import { Button } from "../components/Button";
import { Logo } from "../components/Logo";
import { signIn } from "../lib/passkeys";

export function LoginPage(): JSXElement {
  const [busy, setBusy] = createSignal(false);

  const onClick = async (): Promise<void> => {
    setBusy(true);
    try {
      await signIn();
    } catch (error) {
      showErrorNotification("Could not sign in", { error, durationMs: 8000 });
    }
    setBusy(false);
  };

  return (
    <div class="grid h-screen place-content-center justify-items-center gap-8">
      <Logo />
      <Button
        class="px-8 py-3"
        fa={{ icon: "fa-fingerprint" }}
        text="sign in with a passkey"
        disabled={busy()}
        onClick={() => void onClick()}
      />
    </div>
  );
}
