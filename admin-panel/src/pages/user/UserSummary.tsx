import type { AdminUser } from "@monkeytype/contracts/admin";

import { DiscordAvatar } from "@frontend/components/common/DiscordAvatar";
import { UserBadge } from "@frontend/components/common/UserBadge";
import { showSuccessNotification } from "@frontend/states/notifications";
import { getXpDetails } from "@frontend/utils/levels";
import { For, JSXElement, Show } from "solid-js";

import { Button } from "../../components/Button";
import { Details } from "../../components/Details";
import { LoginMethods } from "../../components/LoginMethods";
import { Time } from "../../components/Time";
import { formatDuration } from "../../lib/format";
import { can } from "../../lib/me";

export function UserSummary(props: { user: AdminUser }): JSXElement {
  const flags = (): string[] => [
    ...(props.user.banned ? ["banned"] : []),
    ...(props.user.lbOptOut ? ["opted out of leaderboards"] : []),
    ...(props.user.needsToChangeName ? ["has to change name"] : []),
    ...(props.user.canReport ? [] : ["can't report"]),
  ];

  const copy = async (text: string): Promise<void> => {
    await navigator.clipboard.writeText(text);
    showSuccessNotification("Copied");
  };

  return (
    <div class="grid gap-4">
      <div class="flex flex-wrap items-center gap-x-4 gap-y-2">
        <div class="flex items-center gap-3 text-3xl">
          <DiscordAvatar
            size={128}
            discordId={props.user.discordId}
            discordAvatar={props.user.discordAvatar}
            class="shrink-0 text-sub"
          />
          <span class="min-w-0 wrap-anywhere">{props.user.name}</span>
        </div>
        <For each={flags()}>
          {(flag) => (
            <span class="rounded-half bg-error px-2 py-1 text-xs text-bg">
              {flag}
            </span>
          )}
        </For>
        <For each={props.user.inventory?.badges}>
          {(badge) => <UserBadge id={badge.id} hideTextOnWidth={false} />}
        </For>
        <Button
          variant="text"
          class="text-xs"
          fa={{ icon: "fa-copy" }}
          text={props.user.uid}
          onClick={() => void copy(props.user.uid)}
        />
        <Button
          variant="text"
          class="text-xs"
          fa={{ icon: "fa-external-link-alt" }}
          text="profile"
          href={`https://monkeytype.com/profile/${encodeURIComponent(props.user.name)}`}
        />
      </div>
      <Show when={can("getUserLogin")}>
        <div class="flex flex-wrap items-center gap-x-6 gap-y-2">
          <Show when={props.user.email}>
            {(email) => (
              <Button
                variant="text"
                class="min-w-0 p-0 text-left wrap-anywhere [--themable-button-text:var(--text-color)]"
                fa={{ icon: "fa-envelope" }}
                text={email()}
                onClick={() => void copy(email())}
              />
            )}
          </Show>
          <LoginMethods uid={props.user.uid} />
        </div>
      </Show>
      <Show when={props.user.note !== ""}>
        <div class="rounded bg-sub-alt p-4 wrap-anywhere whitespace-pre-wrap">
          <div class="text-xs text-sub">note</div>
          {props.user.note}
        </div>
      </Show>
      <Details
        items={[
          ["joined", <Time value={props.user.addedAt} />],
          [
            "level",
            `${getXpDetails(props.user.xp ?? 0).level} (${props.user.xp ?? 0} xp)`,
          ],
          [
            "tests completed / started",
            `${props.user.completedTests ?? 0} / ${props.user.startedTests ?? 0}`,
          ],
          ["time typing", formatDuration(props.user.timeTyping ?? 0)],
          ["streak", `${props.user.streak?.length ?? 0} days`],
          ["longest streak", `${props.user.streak?.maxLength ?? 0} days`],
          [
            "last streak result",
            (props.user.streak?.lastResultTimestamp ?? 0) > 0 ? (
              <Time value={props.user.streak?.lastResultTimestamp ?? 0} />
            ) : undefined,
          ],
          ["streak hour offset", props.user.streak?.hourOffset?.toString()],
          [
            "premium",
            props.user.premium === undefined ? undefined : props.user.premium
                .expirationTimestamp === -1 ? (
              "lifetime"
            ) : (
              <>
                until <Time value={props.user.premium.expirationTimestamp} />
              </>
            ),
          ],
          ["discord id", props.user.discordId],
          ["old names", props.user.nameHistory.join(", ")],
          ["bio", props.user.profile.bio],
          ["keyboard", props.user.profile.keyboard],
          ["github", props.user.profile.github],
          ["twitter", props.user.profile.twitter],
          ["website", props.user.profile.website],
        ]}
      />
    </div>
  );
}
