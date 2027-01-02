import AsyncContent from "@frontend/components/common/AsyncContent";
import { showSuccessNotification } from "@frontend/states/notifications";
import {
  AdminAccount,
  AdminLevel,
  AdminLevelSchema,
} from "@monkeytype/schemas/admin";
import { For, JSXElement, Show } from "solid-js";

import { Button } from "../components/Button";
import { openDialog } from "../components/Dialog";
import { LevelAccess } from "../components/LevelAccess";
import { Page } from "../components/Page";
import { Time } from "../components/Time";
import { api, load } from "../lib/api";
import { formatTime } from "../lib/format";
import { getMe, loadMe } from "../lib/me";
import { queryClient, run, useLoad } from "../lib/query";
import { getSession } from "../lib/session";

const RELOAD = [["getAdmins"]];
const LEVEL_OPTIONS = AdminLevelSchema.options.map((value) => ({
  value,
  text: value,
}));

/** Shows the link of an invite, which the server only returns once. */
async function createInvite(
  request: Promise<{ status: number; body: unknown }>,
): Promise<boolean> {
  const session = getSession();
  let invite = "";
  const created = await run(
    request.then((response) => {
      if (response.status === 200) {
        ({ invite } = (response.body as { data: { invite: string } }).data);
      }
      return response;
    }),
    RELOAD,
  );
  // not for whoever signed in meanwhile
  if (!created || getSession()?.token !== session?.token) return false;

  const link = `${window.location.origin}/register#${invite}`;
  openDialog({
    title: "invite link",
    text: `Send this to them. It works once, for 24 hours, and isn't shown again.\n\n${link}`,
    submit: "copy",
    onSubmit: async () => {
      await navigator.clipboard.writeText(link);
      showSuccessNotification("Copied");
      return true;
    },
  });
  return true;
}

export function AccessPage(): JSXElement {
  const admins = useLoad(
    () => ["getAdmins"],
    async () => load(api.getAdmins()),
  );

  const add = (): void =>
    openDialog({
      title: "give someone access",
      fields: [
        { name: "name", label: "name" },
        {
          name: "level",
          label: "level",
          type: "select",
          options: LEVEL_OPTIONS,
        },
      ],
      details: ({ level }) => (
        <LevelAccess level={(level ?? "moderator") as AdminLevel} />
      ),
      submit: "create invite",
      onSubmit: async ({ name = "", level }) =>
        createInvite(
          api.addAdmin({ body: { name, level: level as AdminLevel } }),
        ),
    });

  return (
    <Page
      title="access"
      fa={{ icon: "fa-key" }}
      actions={<Button fa={{ icon: "fa-plus" }} text="add" onClick={add} />}
    >
      <AsyncContent queries={{ admins }}>
        {({ adminsData }) => (
          <div class="grid gap-2">
            <For each={adminsData()}>{(admin) => <Admin admin={admin} />}</For>
          </div>
        )}
      </AsyncContent>
    </Page>
  );
}

function Admin(props: { admin: AdminAccount }): JSXElement {
  const params = () => ({ id: props.admin._id });
  const isMe = () => getMe()?._id === props.admin._id;

  const removePasskey = (passkey: AdminAccount["passkeys"][number]): void =>
    openDialog({
      title: "remove passkey",
      text: [
        `Signs ${isMe() ? "you" : props.admin.name} out everywhere.`,
        props.admin.passkeys.length === 1
          ? "It's the only one, so signing in again takes a new invite."
          : `Added ${formatTime(passkey.createdAt)}, this passkey won't work anymore.`,
      ].join(" "),
      submit: "remove",
      danger: true,
      onSubmit: async () => {
        const wasMe = isMe();
        const removed = await run(
          api.removePasskey({
            params: { ...params(), credentialId: passkey.credentialId },
          }),
          wasMe ? [] : RELOAD,
        );
        // shows the login
        if (removed && wasMe) await queryClient.invalidateQueries();
        return removed;
      },
    });

  return (
    <div class="flex flex-wrap items-center justify-between gap-4 rounded bg-sub-alt p-4">
      <div>
        {props.admin.name}
        <Show when={isMe()}>
          <span class="text-sub"> (you)</span>
        </Show>
        <span class="text-main"> {props.admin.level}</span>
        <Show when={props.admin.locked}>
          <span class="text-error"> locked out</span>
        </Show>
        <div class="flex flex-wrap gap-x-4 text-xs text-sub">
          <Show when={props.admin.lastLoginAt} fallback="never signed in">
            {(time) => (
              <span>
                signed in <Time value={time()} age />
              </span>
            )}
          </Show>
          <Show when={props.admin.inviteExpiresAt}>
            {(time) => (
              <span>
                invite expires <Time value={time()} age />
              </span>
            )}
          </Show>
        </div>
        <For
          each={props.admin.passkeys}
          fallback={<div class="mt-1 text-xs text-sub">no passkey</div>}
        >
          {(passkey) => (
            <div class="mt-1 flex flex-wrap items-center gap-x-2 text-xs text-sub">
              <span>
                passkey from <Time value={passkey.createdAt} />,{" "}
                <Show when={passkey.lastUsedAt} fallback="never used since">
                  {(time) => (
                    <>
                      used <Time value={time()} age />
                    </>
                  )}
                </Show>
              </span>
              <Button
                variant="text"
                class="text-xs"
                fa={{ icon: "fa-trash" }}
                text="remove passkey"
                onClick={() => removePasskey(passkey)}
              />
            </div>
          )}
        </For>
      </div>
      <div class="flex flex-wrap gap-2">
        <Show when={props.admin.locked}>
          <Button
            variant="text"
            fa={{ icon: "fa-unlock" }}
            text="unlock"
            onClick={() =>
              openDialog({
                title: `unlock ${props.admin.name}`,
                text: "They can sign in with their passkeys again. If one of those might be stolen, remove it first.",
                submit: "unlock",
                onSubmit: async () =>
                  run(api.unlockAdmin({ params: params() }), RELOAD),
              })
            }
          />
        </Show>
        <Button
          variant="text"
          fa={{ icon: "fa-user-shield" }}
          text="level"
          onClick={() =>
            openDialog({
              title: `level of ${props.admin.name}`,
              fields: [
                {
                  name: "level",
                  label: "level",
                  type: "select",
                  options: LEVEL_OPTIONS,
                  value: props.admin.level,
                },
              ],
              details: ({ level }) => (
                <LevelAccess level={(level ?? "moderator") as AdminLevel} />
              ),
              submit: "save",
              onSubmit: async ({ level }) => {
                const wasMe = isMe();
                const changed = await run(
                  api.setAdminLevel({
                    params: params(),
                    body: { level: level as AdminLevel },
                  }),
                  wasMe ? [] : RELOAD,
                );
                // might not be allowed to see this page anymore
                if (changed && wasMe) await loadMe();
                return changed;
              },
            })
          }
        />
        <Show when={!props.admin.locked}>
          <Button
            variant="text"
            fa={{ icon: "fa-link" }}
            text="new invite"
            balloon={{ text: "to add another passkey", position: "left" }}
            onClick={() =>
              void createInvite(api.createInvite({ params: params() }))
            }
          />
        </Show>
        <Button
          variant="text"
          fa={{ icon: "fa-trash" }}
          text="remove"
          onClick={() =>
            openDialog({
              title: `remove ${props.admin.name}`,
              text: "Signs them out right away.",
              submit: "remove",
              danger: true,
              onSubmit: async () => {
                const wasMe = isMe();
                const removed = await run(
                  api.removeAdmin({ params: params() }),
                  wasMe ? [] : RELOAD,
                );
                if (removed && wasMe) await queryClient.invalidateQueries();
                return removed;
              },
            })
          }
        />
      </div>
    </div>
  );
}
