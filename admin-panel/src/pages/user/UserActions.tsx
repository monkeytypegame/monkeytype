import type { AdminUser } from "@monkeytype/contracts/admin";

import { FaSolidIcon } from "@frontend/types/font-awesome";
import { cn } from "@frontend/utils/cn";
import { AllRewards } from "@monkeytype/schemas/users";
import { useNavigate } from "@tanstack/solid-router";
import { For, JSXElement } from "solid-js";

import { Button } from "../../components/Button";
import { openDialog } from "../../components/Dialog";
import { useLogin } from "../../components/LoginMethods";
import { api } from "../../lib/api";
import { can, Endpoint } from "../../lib/me";
import { queryClient, run } from "../../lib/query";

const GROUPS = ["moderation", "contact", "login", "account"] as const;

type Action = {
  needs: Endpoint;
  group: (typeof GROUPS)[number];
  text: string;
  icon: FaSolidIcon;
  danger?: boolean;
  /** hidden if it can't do anything for this user */
  applies?: boolean;
  onClick: () => void;
};

const MAIL_FIELDS = [
  { name: "subject", label: "subject" },
  { name: "body", label: "message", type: "textarea" },
] as const;

export function UserActions(props: { user: AdminUser }): JSXElement {
  const navigate = useNavigate();
  const params = () => ({ uid: props.user.uid });
  const reload = () => [
    ["getUser", props.user.uid],
    ["getUserLogin", props.user.uid],
    ["getUserConfig", props.user.uid],
  ];

  const login = useLogin(() => props.user.uid);
  /** @param check gets the ids of the user's login methods */
  const hasLogin = (check: (methods: string[]) => boolean): boolean => {
    // unknown, so the server has to tell
    if (login.isError) return true;
    const methods = login.isSuccess ? login.data.login?.methods : undefined;
    return methods !== undefined && check(methods.map((it) => it.id));
  };

  /** An action that only has to be confirmed. */
  const confirm = (
    title: string,
    text: string,
    request: () => Promise<{ status: number; body: unknown }>,
    danger = false,
  ): void =>
    openDialog({
      title,
      text,
      submit: title,
      danger,
      onSubmit: async () => run(request(), reload()),
    });

  const actions = (): Action[] => [
    {
      needs: "setNote",
      group: "moderation",
      text: "edit note",
      icon: "fa-sticky-note",
      onClick: () =>
        openDialog({
          title: "edit note",
          fields: [
            {
              name: "note",
              label: "only people with access to the panel see it",
              type: "textarea",
              value: props.user.note,
              required: false,
            },
          ],
          submit: "save",
          onSubmit: async ({ note = "" }) =>
            run(api.setNote({ params: params(), body: { note } }), reload()),
        }),
    },
    {
      needs: "sendMail",
      group: "contact",
      text: "message",
      icon: "fa-envelope",
      onClick: () =>
        openDialog({
          title: `message ${props.user.name}`,
          fields: [...MAIL_FIELDS],
          submit: "send",
          onSubmit: async ({ subject = "", body = "" }) =>
            run(api.sendMail({ params: params(), body: { subject, body } })),
        }),
    },
    {
      needs: "resetName",
      group: "moderation",
      text: "reset name",
      icon: "fa-user-tag",
      onClick: () =>
        confirm(
          "reset name",
          "Sets a random name, asks the user to change it and tells them that the old one was inappropriate.",
          async () => api.resetName({ params: params() }),
        ),
    },
    {
      needs: "setCanReport",
      group: "moderation",
      text: props.user.canReport ? "block reporting" : "allow reporting",
      icon: "fa-flag",
      onClick: () =>
        confirm(
          props.user.canReport ? "block reporting" : "allow reporting",
          "",
          async () =>
            api.setCanReport({
              params: params(),
              body: { canReport: !props.user.canReport },
            }),
        ),
    },
    {
      needs: "setBanned",
      group: "moderation",
      text: props.user.banned ? "unban" : "ban",
      icon: "fa-gavel",
      danger: !props.user.banned,
      onClick: () =>
        confirm(
          props.user.banned ? "unban" : "ban",
          props.user.banned
            ? `${props.user.name} will show up on leaderboards again.`
            : `${props.user.name} will be removed from all leaderboards.`,
          async () =>
            api.setBanned({
              params: params(),
              body: { banned: !props.user.banned },
            }),
          !props.user.banned,
        ),
    },
    {
      needs: "sendRewards",
      group: "contact",
      text: "send rewards",
      icon: "fa-gift",
      onClick: () =>
        openDialog({
          title: `send rewards to ${props.user.name}`,
          fields: [
            ...MAIL_FIELDS,
            { name: "xp", label: "xp", type: "number", required: false },
            {
              name: "badge",
              label: "badge id",
              type: "number",
              required: false,
            },
          ],
          submit: "send",
          onSubmit: async ({ subject = "", body = "", xp, badge }) => {
            const rewards: AllRewards[] = [];
            if (xp !== undefined && xp !== "") {
              rewards.push({ type: "xp", item: Number(xp) });
            }
            if (badge !== undefined && badge !== "") {
              rewards.push({ type: "badge", item: { id: Number(badge) } });
            }
            return run(
              api.sendRewards({
                params: params(),
                body: { subject, body, rewards },
              }),
            );
          },
        }),
    },
    {
      needs: "setEmail",
      group: "login",
      text: "change email",
      icon: "fa-at",
      applies: hasLogin(() => true),
      onClick: () =>
        openDialog({
          title: "change email",
          text: "Also signs the user out everywhere.",
          fields: [{ name: "email", label: "new email" }],
          submit: "change",
          onSubmit: async ({ email = "" }) =>
            run(api.setEmail({ params: params(), body: { email } }), reload()),
        }),
    },
    {
      needs: "sendPasswordReset",
      group: "login",
      text: "send password reset",
      icon: "fa-unlock-alt",
      applies: hasLogin((it) => it.includes("password")),
      onClick: () =>
        confirm("send password reset", "", async () =>
          api.sendPasswordReset({ params: params() }),
        ),
    },
    {
      needs: "addPassword",
      group: "login",
      text: "add password login",
      icon: "fa-key",
      applies: hasLogin((it) => !it.includes("password")),
      onClick: () =>
        confirm(
          "add password login",
          "Sets a random password that nobody gets to see, and sends the user an email to change it.",
          async () => api.addPassword({ params: params() }),
        ),
    },
    {
      needs: "removeGoogleLogin",
      group: "login",
      text: "remove google login",
      icon: "fa-unlink",
      // not if it's the only way to sign in
      applies: hasLogin((it) => it.includes("google.com") && it.length > 1),
      onClick: () =>
        confirm("remove google login", "", async () =>
          api.removeGoogleLogin({ params: params() }),
        ),
    },
    {
      needs: "signOutUser",
      group: "login",
      text: "sign out everywhere",
      icon: "fa-sign-out-alt",
      applies: hasLogin(() => true),
      onClick: () =>
        confirm("sign out everywhere", "", async () =>
          api.signOutUser({ params: params() }),
        ),
    },
    {
      needs: "resetUserConfig",
      group: "account",
      text: "reset config",
      icon: "fa-undo",
      onClick: () =>
        confirm(
          "reset config",
          "Every setting goes back to its default. This can't be undone.",
          async () => api.resetUserConfig({ params: params() }),
          true,
        ),
    },
    {
      needs: "clearStreakHourOffset",
      group: "account",
      text: "clear streak offset",
      icon: "fa-clock",
      applies: props.user.streak?.hourOffset !== undefined,
      onClick: () =>
        confirm(
          "clear streak offset",
          "The user can set their streak hour offset again.",
          async () => api.clearStreakHourOffset({ params: params() }),
        ),
    },
    {
      needs: "deleteUser",
      group: "account",
      text: "delete user",
      icon: "fa-trash",
      danger: true,
      onClick: () =>
        openDialog({
          title: `delete ${props.user.name}`,
          text: "Deletes the account and everything in it. This can't be undone.",
          fields: [{ name: "confirmName", label: "type the user's name" }],
          submit: "delete",
          danger: true,
          onSubmit: async ({ confirmName = "" }) => {
            const deleted = await run(
              api.deleteUser({ params: params(), body: { confirmName } }),
              [["findUsers"]],
            );
            if (deleted) {
              void navigate({ to: "/users" });
              queryClient.removeQueries({
                queryKey: ["getUser", props.user.uid],
              });
            }
            return deleted;
          },
        }),
    },
  ];

  const inGroup = (group: Action["group"]): Action[] =>
    actions().filter(
      (it) => it.group === group && can(it.needs) && it.applies !== false,
    );

  return (
    <div class="grid grid-cols-1 gap-4 rounded border-2 border-sub-alt p-2 sm:grid-cols-[repeat(auto-fit,minmax(14rem,1fr))]">
      <For each={GROUPS.filter((group) => inGroup(group).length > 0)}>
        {(group) => (
          <div class="grid min-w-0 grid-cols-1 content-start">
            <div class="px-3 py-1 text-xs text-sub">{group}</div>
            <For each={inGroup(group)}>
              {(action) => (
                <Button
                  variant="text"
                  fa={{ icon: action.icon, fixedWidth: true }}
                  text={action.text}
                  class={cn(
                    "justify-start px-3 text-left hover:bg-sub-alt",
                    action.danger
                      ? "[--themable-button-text:var(--error-color)]"
                      : "[--themable-button-text:var(--text-color)]",
                  )}
                  onClick={() => action.onClick()}
                />
              )}
            </For>
          </div>
        )}
      </For>
    </div>
  );
}
