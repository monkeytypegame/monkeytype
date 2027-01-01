import { showErrorNotification } from "@frontend/states/notifications";
import { useNavigate } from "@tanstack/solid-router";
import { createSignal, JSXElement, Show } from "solid-js";

import { Button } from "../components/Button";
import { Logo } from "../components/Logo";
import { register } from "../lib/passkeys";

export function RegisterPage(): JSXElement {
  const navigate = useNavigate();
  const [busy, setBusy] = createSignal(false);
  // after the #, so that it's never sent to a server as part of the url
  const invite = window.location.hash.slice(1);

  const onClick = async (): Promise<void> => {
    setBusy(true);
    try {
      await register(invite);
      await navigate({ to: "/users", replace: true });
    } catch (error) {
      showErrorNotification("Could not create a passkey", {
        error,
        durationMs: 8000,
      });
    }
    setBusy(false);
  };

  return (
    <div class="grid h-screen place-content-center justify-items-center gap-8 p-4 text-center">
      <Logo />
      <Show when={invite !== ""} fallback="This invite link is incomplete.">
        <div>
          You&apos;ve been invited to the admin panel.
          <br />
          Create a passkey to sign in with. This link only works once.
        </div>
        <Button
          class="px-8 py-3"
          fa={{ icon: "fa-fingerprint" }}
          text="create a passkey"
          disabled={busy()}
          onClick={() => void onClick()}
        />
      </Show>
    </div>
  );
}
