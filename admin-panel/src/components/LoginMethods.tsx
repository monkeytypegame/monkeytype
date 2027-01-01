import { Fa, FaProps } from "@frontend/components/common/Fa";
import { For, JSXElement, Match, Switch } from "solid-js";

import { api, load } from "../lib/api";
import { can } from "../lib/me";
import { useLoad } from "../lib/query";

type Method = { name: string; fa: FaProps };

const METHODS: Record<string, Method> = {
  password: { name: "password", fa: { icon: "fa-key" } },
  "google.com": {
    name: "google",
    fa: { icon: "fa-google", variant: "brand" },
  },
  "github.com": {
    name: "github",
    fa: { icon: "fa-github", variant: "brand" },
  },
};

/** How a login provider's id, like google.com, is shown. */
export const getMethod = (id: string): Method =>
  METHODS[id] ?? { name: id, fa: { icon: "fa-sign-in-alt" } };

export const useLogin = (uid: () => string) =>
  useLoad(
    () => ["getUserLogin", uid()],
    async () => load(api.getUserLogin({ params: { uid: uid() } })),
    () => can("getUserLogin"),
  );

/** What a user can sign in with. */
export function LoginMethods(props: { uid: string }): JSXElement {
  const login = useLogin(() => props.uid);
  const methods = () => login.data?.login?.methods ?? [];
  return (
    <Switch>
      <Match when={login.isError}>
        <span class="text-sub">{"login methods couldn't be loaded"}</span>
      </Match>
      <Match when={login.isSuccess && methods().length === 0}>
        <span class="text-error">
          {login.data?.login === null
            ? "has no login in firebase"
            : "no way to sign in"}
        </span>
      </Match>
      <Match when={login.isSuccess}>
        <For each={methods().map((it) => getMethod(it.id))}>
          {(method) => (
            <span class="flex items-center gap-2">
              <Fa {...method.fa} class="text-sub" />
              {method.name}
            </span>
          )}
        </For>
      </Match>
    </Switch>
  );
}
