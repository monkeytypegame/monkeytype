import AsyncContent from "@frontend/components/common/AsyncContent";
import { For, JSXElement, Show } from "solid-js";

import { Button } from "../components/Button";
import { openDialog } from "../components/Dialog";
import { Page } from "../components/Page";
import { PsaList } from "../components/PsaList";
import { openPsaDialog } from "../components/psas";
import { Toggle } from "../components/Toggle";
import { api, load } from "../lib/api";
import { buildPatch } from "../lib/configuration";
import { can } from "../lib/me";
import { queryClient, run, useLoad } from "../lib/query";
import { Switch, SWITCHES } from "../lib/switches";

/** For emergencies, so everything has to work on a phone. */
export function PanicPage(): JSXElement {
  const configuration = useLoad(
    () => ["getConfiguration"],
    async () => load(api.getConfiguration()),
  );

  const change = ({ path, label, hint }: Switch, value: boolean): void =>
    openDialog({
      title: `turn ${label} ${value ? "on" : "off"}?`,
      text: hint,
      submit: `turn ${value ? "on" : "off"}`,
      danger: true,
      onSubmit: async () =>
        run(
          api.updateConfiguration({
            body: {
              configuration: buildPatch([[path, value]]),
            },
          }),
          [["getConfiguration"]],
        ),
    });

  const lockAdmins = (): void =>
    openDialog({
      title: "lock everyone else out?",
      text: "Signs out everybody, including you, and cancels all invites. Only you can sign in again, until you unlock the others on the access page.",
      submit: "lock out",
      danger: true,
      onSubmit: async () => {
        const locked = await run(api.lockAdmins(), []);
        // shows the login
        if (locked) await queryClient.invalidateQueries();
        return locked;
      },
    });

  return (
    <Page title="panic" fa={{ icon: "fa-exclamation-triangle" }}>
      <div class="grid gap-8 xl:grid-cols-2">
        <AsyncContent queries={{ configuration }}>
          {({ configurationData }) => (
            <div class="grid content-start gap-4">
              <For each={SWITCHES}>
                {(it) => (
                  <Toggle
                    big
                    label={it.label}
                    hint={it.hint}
                    value={it.get(configurationData())}
                    onChange={(value) => change(it, value)}
                  />
                )}
              </For>
            </div>
          )}
        </AsyncContent>
        <div class="grid content-start gap-4">
          <div class="text-sub">tell everybody on the site</div>
          <div class="grid gap-2">
            <For
              each={[
                "We're having some issues right now and are looking into it.",
                "Results might not save at the moment. We're working on it.",
                "We'll be down for maintenance soon.",
              ]}
            >
              {(message) => (
                <Button
                  class="justify-start px-4 py-5 text-left text-lg"
                  text={message}
                  onClick={() => openPsaDialog({ message, level: -1 })}
                />
              )}
            </For>
            <Button
              class="py-5 text-lg"
              fa={{ icon: "fa-plus" }}
              text="write another"
              onClick={() => openPsaDialog()}
            />
          </div>
          <PsaList />
          <Show when={can("lockAdmins")}>
            <div class="text-sub">if someone stole a login to the panel</div>
            <Button
              class="py-5 text-lg"
              danger
              fa={{ icon: "fa-user-lock" }}
              text="lock everyone else out"
              onClick={lockAdmins}
            />
          </Show>
        </div>
      </div>
    </Page>
  );
}
