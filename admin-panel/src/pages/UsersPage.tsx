import type { AdminUserSummary } from "@monkeytype/contracts/admin";

import AsyncContent from "@frontend/components/common/AsyncContent";
import { DiscordAvatar } from "@frontend/components/common/DiscordAvatar";
import { JSXElement, Show } from "solid-js";

import { Button } from "../components/Button";
import { DataTable } from "../components/DataTable";
import { Page } from "../components/Page";
import { Time } from "../components/Time";
import {
  getSearch,
  loadUsers,
  searchKey,
  UserSearch,
} from "../components/UserSearch";
import { useLoad } from "../lib/query";

// the same way as the search, which ignores case and accents
const startsWith = (users: AdminUserSummary[]): boolean => {
  const value = getSearch() ?? "";
  return users.every(
    ({ name }) =>
      name
        .slice(0, value.length)
        .localeCompare(value, "en", { sensitivity: "base" }) === 0,
  );
};

export function UsersPage(): JSXElement {
  const users = useLoad(
    () => searchKey(),
    loadUsers,
    () => getSearch() !== null,
  );

  return (
    <Page title="users" fa={{ icon: "fa-user" }}>
      <UserSearch />
      <Show when={getSearch() !== null}>
        <AsyncContent queries={{ users }}>
          {({ usersData }) => (
            <>
              <Show when={!usersData().isExact && usersData().users.length > 0}>
                <div class="text-sub">
                  {`No exact match. These ${startsWith(usersData().users) ? "start with" : "contain"} "${getSearch()}":`}
                </div>
              </Show>
              <DataTable
                rows={usersData().users}
                empty="Nobody found."
                columns={[
                  {
                    name: "name",
                    cell: (user) => (
                      <div class="flex items-center gap-2">
                        <DiscordAvatar
                          size={64}
                          discordId={user.discordId}
                          discordAvatar={user.discordAvatar}
                          class="shrink-0 text-sub"
                        />
                        <Button
                          to="/users/$uid"
                          params={{ uid: user.uid }}
                          variant="text"
                          class="p-0 [--themable-button-text:var(--text-color)]"
                          text={user.name}
                        />
                      </div>
                    ),
                  },
                  {
                    name: "banned",
                    cell: (user) => (
                      <span class="text-error">
                        {user.banned ? "banned" : ""}
                      </span>
                    ),
                  },
                  { name: "discord id", cell: (user) => user.discordId ?? "" },
                  { name: "uid", cell: (user) => user.uid },
                  {
                    name: "joined",
                    cell: (user) => <Time value={user.addedAt} />,
                  },
                ]}
              />
            </>
          )}
        </AsyncContent>
      </Show>
    </Page>
  );
}
