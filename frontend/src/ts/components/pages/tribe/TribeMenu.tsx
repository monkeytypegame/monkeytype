import { tryCatch } from "@monkeytype/util/trycatch";
import {
  createSignal,
  For,
  JSXElement,
  onCleanup,
  onMount,
  Show,
} from "solid-js";

import type { SystemStats } from "../../../tribe/types";

import { isAuthenticated } from "../../../auth/state";
import { getUserData } from "../../../queries/user";
import { showModal } from "../../../states/modals";
import { getRoutePage } from "../../../states/router";
import { getMatchmakingQueues } from "../../../states/tribe";
import {
  isCreatingRoom,
  isMatchmakingJoining,
  joinMatchmaking,
  showEnterRoomCodeModal,
} from "../../../tribe/tribe";
import tribeSocket from "../../../tribe/tribe-socket";
import { isDevEnvironment } from "../../../utils/env";
import { Button } from "../../common/Button";
import { Fa } from "../../common/Fa";
import { TribeHeader } from "./TribeHeader";
import { TribeMenuButton } from "./TribeMenuButton";

type MenuStats = {
  online: number;
  // waiting in the admission queue
  queued: number | undefined;
  racing: number | undefined;
  inRoom: number | undefined;
  version: string;
  ping: number;
  rooms: [number, number];
  // matchmaking players, by queue id
  mmPlayers: { waiting: number; racing: number }[];
};

// the server pushes the stats; this request only measures the ping
const pingRefreshMs = 10000;

export function TribeMenu(): JSXElement {
  const [stats, setStats] = createSignal<MenuStats | undefined>();
  const [isLoadingStats, setIsLoadingStats] = createSignal(false);

  const applyStats = (
    data: Pick<SystemStats, "stats">,
    ping: number | undefined,
  ): void => {
    // a push keeps the last measured ping
    setStats((previous) => ({
      online: data.stats[0],
      queued: data.stats[6],
      racing: data.stats[4],
      inRoom: data.stats[5],
      version: data.stats[3],
      ping: ping ?? previous?.ping ?? 0,
      rooms: data.stats[1].custom,
      mmPlayers: data.stats[1].mmPlayers ?? [],
    }));
  };

  const refreshStats = async (): Promise<void> => {
    setIsLoadingStats(true);
    const start = performance.now();
    const { data, error } = await tryCatch(tribeSocket.out.system.stats());
    setIsLoadingStats(false);
    // no answer: the next refresh tries again
    if (error) return;
    applyStats(data, Math.round(performance.now() - start));
  };

  onMount(() => {
    void refreshStats();
    // pushed by the server while the menu is open
    const unlisten = tribeSocket.in.system.statsUpdate((data) =>
      applyStats(data, undefined),
    );
    tribeSocket.out.system.statsSubscribe();
    const interval = setInterval(() => {
      if (getRoutePage() === "tribe") void refreshStats();
    }, pingRefreshMs);
    onCleanup(() => {
      clearInterval(interval);
      unlisten();
      tribeSocket.out.system.statsUnsubscribe();
    });
  });

  return (
    <div class="grid grid-cols-[3fr_1fr] gap-x-8 gap-y-2 select-none">
      {/* stats below, an icon on the right */}
      <TribeHeader
        class="col-span-2"
        title={
          <>
            Welcome to <span class="text-main">Tribe</span> Beta
          </>
        }
        subtitle={
          <>
            <Show when={stats()} fallback="connecting">
              {(s) => (
                <>
                  online <span class="text-text">{s().online}</span>
                  <Show when={(s().queued ?? 0) > 0}>
                    {" · "}in queue <span class="text-text">{s().queued}</span>
                  </Show>
                  <Show when={s().inRoom !== undefined}>
                    {" · "}in room <span class="text-text">{s().inRoom}</span>
                  </Show>
                  <Show when={s().racing !== undefined}>
                    {" · "}typing <span class="text-text">{s().racing}</span>
                  </Show>{" "}
                  · version {s().version} · ping {s().ping}ms
                </>
              )}
            </Show>
            <Show when={isLoadingStats()}>
              {" "}
              <Fa icon="fa-circle-notch" spin />
            </Show>
          </>
        }
        right={() => (
          <div class="flex items-center gap-4 max-sm:flex-col-reverse max-sm:items-end">
            <Show when={getUserData()?.isAdmin}>
              <Button
                to="/tribe/admin"
                text="admin panel"
                fa={{ icon: "fa-tools" }}
              />
            </Show>
            <div class="text-5xl text-sub">
              <Fa icon="fa-satellite" />
            </div>
          </div>
        )}
      />
      {/* like the lobby's separator */}
      <div class="col-span-2 my-4 h-1 rounded bg-sub-alt"></div>
      <Show when={getMatchmakingQueues().length > 0}>
        {/* titles sit nearer their buttons than the section above */}
        <div class="col-span-2 grid gap-2">
          <div class="text-sub">matchmaking</div>
          {/* as many queues as the server has, sharing the row if it's wide */}
          <div class="grid gap-4 sm:auto-rows-[minmax(8rem,auto)] sm:grid-cols-2 lg:auto-cols-fr lg:grid-flow-col lg:grid-cols-none">
            <For each={getMatchmakingQueues()}>
              {(queue) => (
                <TribeMenuButton
                  icon="fa-bolt"
                  text={queue.name}
                  subtext={`${stats()?.mmPlayers[queue.id]?.waiting ?? 0} waiting · ${stats()?.mmPlayers[queue.id]?.racing ?? 0} typing`}
                  disabled={isCreatingRoom() || isMatchmakingJoining()}
                  onClick={() => joinMatchmaking(queue.id)}
                />
              )}
            </For>
          </div>
        </div>
      </Show>
      <div class="col-span-2 mt-4 grid gap-2">
        <div class="text-sub">custom rooms</div>
        <div class="grid gap-4 sm:auto-rows-[minmax(8rem,auto)] sm:grid-cols-3">
          <TribeMenuButton
            icon="fa-users"
            text="Create room"
            subtext={
              isAuthenticated()
                ? `Rooms: ${stats()?.rooms[0] ?? 0}`
                : "Sign in to create a room"
            }
            // the tribe server refuses guests: room_create
            disabled={isCreatingRoom() || !isAuthenticated()}
            onClick={() => showModal("TribeCreateRoom")}
          />
          <TribeMenuButton
            icon="fa-list"
            text="Browse public rooms"
            subtext={`Rooms: ${stats()?.rooms[1] ?? 0}`}
            disabled={isCreatingRoom()}
            onClick={() => showModal("TribeBrowsePublicRooms")}
          />
          <TribeMenuButton
            icon="fa-code"
            text="Enter code"
            subtext="Join using a room code"
            disabled={isCreatingRoom()}
            onClick={showEnterRoomCodeModal}
          />
        </div>
      </div>
      <Show when={isDevEnvironment()}>
        <Button
          class="col-span-2"
          text="dev room"
          onClick={() => void tribeSocket.out.dev?.room()}
        />
      </Show>
      <div class="col-span-2 mt-8 grid gap-4 text-sub">
        <p>
          Tribe is in beta, which means this is just the beginning and there are
          many more things to come. Please be sure to send your thoughts and
          feedback my way via email or on Discord. If you find an issue please
          report it, ideally with steps on how to reproduce it. With your help,
          Tribe can only get better and better. Thank you for playing.
        </p>
        <p>Hope you have fun!</p>
        <p>- Miodec</p>
      </div>
    </div>
  );
}
