import {
  createMemo,
  createSignal,
  For,
  JSXElement,
  onCleanup,
  onMount,
  Show,
} from "solid-js";
import { createStore, reconcile } from "solid-js/store";

import {
  showErrorNotification,
  showSuccessNotification,
} from "../../../states/notifications";
import { showSimpleModal } from "../../../states/simple-modal";
import { watchRoom } from "../../../tribe/tribe";
import {
  AdminAction,
  AdminOverview,
  AdminPlayer,
  AdminTicketError,
  getOverview,
  runAction,
  searchPlayers,
  searchRooms,
} from "../../../tribe/tribe-admin";
import { H2, H3 } from "../../common/Headers";
import { NotFoundPage } from "../404Page";
import { TribeAdminPlayers } from "./TribeAdminPlayers";
import { TribeAdminRoom } from "./TribeAdminRoom";

const refreshMs = 5000;

function formatCount(count: number, noun: string): string {
  return `${count} ${noun}${count === 1 ? "" : "s"}`;
}

/**
 * Every room on the tribe server, with its players, to watch, close or kick.
 * For admins: anyone else gets the 404 page.
 */
export function TribeAdminPage(): JSXElement {
  const [overview, setOverview] = createStore<AdminOverview>({
    now: 0,
    rooms: [],
    roomless: [],
  });
  const [hasLoaded, setHasLoaded] = createSignal(false);
  const [isNotAdmin, setIsNotAdmin] = createSignal(false);
  const [error, setError] = createSignal<string>();
  const [search, setSearch] = createSignal("");

  let latestLoad = 0;
  let isLoading = false;
  let interval: ReturnType<typeof setInterval> | undefined;
  const load = async (): Promise<void> => {
    const thisLoad = ++latestLoad;
    isLoading = true;
    try {
      const loaded = await getOverview();
      // an action started a later one
      if (thisLoad !== latestLoad) return;
      // keeps unchanged rows, and with them a focused button
      setOverview(reconcile(loaded, { key: "id" }));
      setHasLoaded(true);
      setError(undefined);
    } catch (e) {
      if (thisLoad !== latestLoad) return;
      if (e instanceof AdminTicketError) {
        if (e.status === 403) {
          clearInterval(interval);
          setIsNotAdmin(true);
          return;
        }
        // reloaded too quickly: not known yet if they're an admin, the next
        // try tells
        if (e.status === 429 && !hasLoaded()) return;
      }
      setError((e as Error).message);
    } finally {
      if (thisLoad === latestLoad) isLoading = false;
    }
  };

  onMount(() => {
    void load();
    interval = setInterval(() => {
      if (!isLoading && !document.hidden) void load();
    }, refreshMs);
  });
  onCleanup(() => {
    clearInterval(interval);
    latestLoad++;
  });

  const run = async (action: AdminAction, done: string): Promise<void> => {
    try {
      await runAction(action);
      showSuccessNotification(done, { customTitle: "Tribe admin" });
    } catch (e) {
      showErrorNotification((e as Error).message, {
        customTitle: "Tribe admin",
      });
    }
    await load();
  };

  const confirm = (
    options: { title: string; text: string; buttonText: string; done: string },
    action: AdminAction,
  ): void => {
    showSimpleModal({
      title: options.title,
      text: options.text,
      buttonText: options.buttonText,
      execFn: async () => {
        await run(action, options.done);
        return { status: "success", showNotification: false };
      },
    });
  };

  const kick = (player: AdminPlayer): void =>
    confirm(
      {
        title: `Kick ${player.name}?`,
        text: "They're disconnected from Tribe, but can come right back.",
        buttonText: "kick",
        done: `Kicked ${player.name}`,
      },
      { path: "kick", body: { userId: player.id } },
    );

  const rooms = createMemo(() => searchRooms(overview.rooms, search()));
  // only when looked for: the page is about the rooms
  const roomless = createMemo(() =>
    search().trim() === "" ? [] : searchPlayers(overview.roomless, search()),
  );
  const totals = createMemo(() => {
    const players = [
      ...overview.rooms.flatMap((room) => room.players),
      ...overview.roomless,
    ];
    const queued = players.filter((it) => it.isQueued).length;
    return [
      formatCount(overview.rooms.length, "room"),
      formatCount(players.length, "player"),
      formatCount(players.filter((it) => it.isGuest).length, "guest"),
      ...(queued > 0 ? [`${queued} in queue`] : []),
    ].join(" · ");
  });

  return (
    <Show when={!isNotAdmin()} fallback={<NotFoundPage />}>
      <div class="content-grid grid content-start gap-8">
        <Show when={hasLoaded() || error() !== undefined}>
          <div>
            <H2 text="Tribe admin" fa={{ icon: "fa-satellite" }} class="pb-0" />
            <Show when={error()}>
              <div class="mt-4 text-error" role="alert">
                {error()}
              </div>
            </Show>
          </div>
        </Show>
        <Show when={hasLoaded()}>
          <div class="flex flex-wrap items-center justify-between gap-4">
            <div class="text-sub">{totals()}</div>
            <input
              type="text"
              class="w-72 max-w-full"
              placeholder="search rooms and players"
              aria-label="Search rooms and players"
              value={search()}
              onInput={(e) => setSearch(e.currentTarget.value)}
            />
          </div>

          <section>
            <div>
              <For
                each={rooms()}
                fallback={
                  <div class="text-sub">
                    {overview.rooms.length > 0
                      ? "No rooms match your search"
                      : "No rooms right now"}
                  </div>
                }
              >
                {(room) => (
                  <TribeAdminRoom
                    room={room}
                    search={search()}
                    now={overview.now}
                    onKick={kick}
                    onWatch={() => watchRoom(room.id)}
                    onClose={() =>
                      confirm(
                        {
                          title: `Close ${room.name}?`,
                          text: "Everyone is sent back to the Tribe menu, and a race under way is lost.",
                          buttonText: "close room",
                          done: `Closed ${room.name}`,
                        },
                        { path: "close-room", body: { roomId: room.id } },
                      )
                    }
                  />
                )}
              </For>
            </div>
          </section>

          <Show when={roomless().length > 0}>
            <section>
              <H3 text="not in a room" fa={{ icon: "fa-user" }} />
              <TribeAdminPlayers
                players={roomless()}
                now={overview.now}
                onKick={kick}
              />
            </section>
          </Show>
        </Show>
        <Show when={!hasLoaded() && error() === undefined}>
          <div class="text-sub">Loading...</div>
        </Show>
      </div>
    </Show>
  );
}
