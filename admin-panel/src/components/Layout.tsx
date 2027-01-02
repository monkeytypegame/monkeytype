import { FaProps } from "@frontend/components/common/Fa";
import { LoadingCircle } from "@frontend/components/common/LoadingCircle";
import { cn } from "@frontend/utils/cn";
import { Outlet, useLocation } from "@tanstack/solid-router";
import {
  createEffect,
  createSignal,
  For,
  JSXElement,
  on,
  Show,
} from "solid-js";

import { api } from "../lib/api";
import { can, Endpoint, getMe, loadMe, setMe } from "../lib/me";
import { queryClient } from "../lib/query";
import { endSession, getSession } from "../lib/session";
import { LoginPage } from "../pages/LoginPage";
import { Button } from "./Button";
import { closeDialog } from "./Dialog";
import { Logo } from "./Logo";
import { clearSearch } from "./UserSearch";

const PAGES = [
  { to: "/", text: "home", icon: "fa-home", needs: "getMe" },
  { to: "/users", text: "users", icon: "fa-user", needs: "findUsers" },
  { to: "/reports", text: "reports", icon: "fa-flag", needs: "getReports" },
  { to: "/psas", text: "psas", icon: "fa-bullhorn", needs: "addPsa" },
  { to: "/links", text: "links", icon: "fa-link", needs: "getLinks" },
  { to: "/errors", text: "errors", icon: "fa-bug", needs: "getErrors" },
  {
    to: "/configuration",
    text: "configuration",
    icon: "fa-cog",
    needs: "getConfiguration",
  },
  {
    to: "/panic",
    text: "panic",
    icon: "fa-exclamation-triangle",
    needs: "updateConfiguration",
  },
  { to: "/deploy", text: "deploy", icon: "fa-rocket", needs: "deploy" },
  {
    to: "/event-log-viewer",
    text: "event logs",
    icon: "fa-wave-square",
    needs: "inspectResult",
  },
  {
    to: "/audit-log",
    text: "audit log",
    icon: "fa-history",
    needs: "getAuditLog",
  },
  { to: "/access", text: "access", icon: "fa-key", needs: "getAdmins" },
] as const satisfies {
  to: string;
  text: string;
  icon: FaProps["icon"];
  needs: Endpoint;
}[];

/** Everything that needs a session. Shows the login without one. */
export function Layout(): JSXElement {
  const [menuOpen, setMenuOpen] = createSignal(false);
  const [failed, setFailed] = createSignal(false);
  const location = useLocation();

  const tryToLoadMe = (): void => {
    setFailed(false);
    const session = getSession();
    loadMe().catch(() => {
      if (getSession()?.token === session?.token) setFailed(true);
    });
  };

  createEffect(
    on(getSession, (session) => {
      // the next one to sign in can have a lower level
      setMe(null);
      queryClient.clear();
      closeDialog();
      clearSearch();
      if (session !== null) tryToLoadMe();
    }),
  );
  createEffect(
    on(
      () => location().pathname,
      () => setMenuOpen(false),
    ),
  );

  const isCurrent = (page: (typeof PAGES)[number]): boolean =>
    page.to === "/"
      ? location().pathname === "/"
      : location().pathname.startsWith(page.to);
  // the menu hides these pages, but not the address
  const isAllowed = (): boolean => {
    const page = PAGES.find(isCurrent);
    return page === undefined || can(page.needs);
  };

  const signOut = async (): Promise<void> => {
    const session = getSession();
    await api.logout().catch(() => undefined);
    if (session !== null) endSession(session.token);
  };

  return (
    <Show when={getSession() !== null} fallback={<LoginPage />}>
      <Show
        when={getMe()}
        fallback={
          <Show
            when={failed()}
            fallback={<LoadingCircle class="h-screen text-4xl" />}
          >
            <div class="grid h-screen place-content-center gap-4 text-center">
              Could not reach the server.
              <Button text="try again" onClick={tryToLoadMe} />
            </div>
          </Show>
        }
      >
        {(me) => (
          <div class="mx-auto grid max-w-[1536px] gap-8 px-4 py-8 md:grid-cols-[11rem_minmax(0,1fr)] md:px-8">
            <header class="flex items-center justify-between md:col-span-2">
              <Logo />
              <div class="flex items-center gap-2">
                <span class="hidden text-right text-sm sm:block">
                  {me().name}
                  <span class="block text-xs text-sub">{me().level}</span>
                </span>
                <Button
                  variant="text"
                  fa={{ icon: "fa-sign-out-alt", fixedWidth: true }}
                  balloon={{ text: "sign out", position: "left" }}
                  onClick={() => void signOut()}
                />
                <Button
                  class="md:hidden"
                  variant="text"
                  active={menuOpen()}
                  fa={{ icon: "fa-bars", fixedWidth: true }}
                  balloon={{ text: "menu", position: "left" }}
                  onClick={() => setMenuOpen(!menuOpen())}
                />
              </div>
            </header>
            <nav
              class={cn(
                "grid-cols-2 content-start gap-1 md:sticky md:top-8 md:grid md:grid-cols-1 md:self-start",
                menuOpen() ? "grid" : "hidden",
              )}
            >
              <For each={PAGES.filter((page) => can(page.needs))}>
                {(page) => (
                  <Button
                    to={page.to}
                    variant="text"
                    class={cn(
                      "justify-start py-2",
                      isCurrent(page) &&
                        "[--themable-button-text:var(--main-color)]",
                    )}
                    fa={{ icon: page.icon, fixedWidth: true }}
                    text={page.text}
                  />
                )}
              </For>
            </nav>
            <main class="min-w-0">
              <Show
                when={isAllowed()}
                fallback={`Your level (${me().level}) can't open this page.`}
              >
                <Outlet />
              </Show>
            </main>
          </div>
        )}
      </Show>
    </Show>
  );
}
