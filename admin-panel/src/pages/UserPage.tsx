import AsyncContent from "@frontend/components/common/AsyncContent";
import { useNavigate, useParams, useSearch } from "@tanstack/solid-router";
import { For, JSXElement, Match, Show, Switch } from "solid-js";

import { Button } from "../components/Button";
import { api, load } from "../lib/api";
import { can, Endpoint } from "../lib/me";
import { useLoad } from "../lib/query";
import { UserTab } from "../lib/user-tab";
import { PersonalBests } from "./user/PersonalBests";
import { UserActions } from "./user/UserActions";
import { UserConfig } from "./user/UserConfig";
import { UserLogin } from "./user/UserLogin";
import { UserLogs } from "./user/UserLogs";
import { UserResults } from "./user/UserResults";
import { UserSummary } from "./user/UserSummary";

const TABS: { tab: UserTab; needs: Endpoint }[] = [
  { tab: "results", needs: "getUserResults" },
  { tab: "personal bests", needs: "getUser" },
  { tab: "logs", needs: "getUserLogs" },
  { tab: "login", needs: "getUserLogin" },
  { tab: "config", needs: "getUserConfig" },
];

export function UserPage(): JSXElement {
  const params = useParams({ from: "/layout/users/$uid" });
  const search = useSearch({ from: "/layout/users/$uid" });
  const navigate = useNavigate();
  const uid = () => params().uid;
  const tab = (): UserTab => search().tab ?? "results";

  const user = useLoad(
    () => ["getUser", uid()],
    async () => load(api.getUser({ params: { uid: uid() } })),
  );

  return (
    // a different user starts from scratch
    <Show when={uid()} keyed>
      <AsyncContent queries={{ user }}>
        {({ userData }) => (
          <div class="grid min-w-0 content-start gap-6">
            <UserSummary user={userData()} />
            <UserActions user={userData()} />
            <div class="flex flex-wrap gap-2 border-b-2 border-sub-alt pb-2">
              <For each={TABS.filter((it) => can(it.needs))}>
                {(it) => (
                  <Button
                    variant="text"
                    text={it.tab}
                    active={tab() === it.tab}
                    onClick={() =>
                      void navigate({
                        to: "/users/$uid",
                        params: { uid: uid() },
                        search: { tab: it.tab },
                        replace: true,
                      })
                    }
                  />
                )}
              </For>
            </div>
            <Switch>
              <Match when={tab() === "results"}>
                <UserResults user={userData()} />
              </Match>
              <Match when={tab() === "personal bests"}>
                <PersonalBests user={userData()} />
              </Match>
              <Match when={tab() === "logs"}>
                <UserLogs uid={uid()} />
              </Match>
              <Match when={tab() === "login"}>
                <UserLogin uid={uid()} />
              </Match>
              <Match when={tab() === "config"}>
                <UserConfig uid={uid()} />
              </Match>
            </Switch>
          </div>
        )}
      </AsyncContent>
    </Show>
  );
}
