import {
  createSignal,
  For,
  JSXElement,
  onCleanup,
  onMount,
  Show,
} from "solid-js";

import {
  showErrorNotification,
  showSuccessNotification,
} from "../../../states/notifications";
import {
  AdminPlayer,
  AdminRoomDebug,
  getRoomDebug,
} from "../../../tribe/tribe-admin";
import {
  getDebugText,
  getResultPlayers,
  getRoomFacts,
} from "../../../tribe/tribe-admin-debug";
import { Button } from "../../common/Button";
import { H3 } from "../../common/Headers";
import { RoomColor } from "../../common/RoomColor";
import { TribeAdminChat } from "./TribeAdminChat";
import { TribeAdminEvents } from "./TribeAdminEvents";
import { TribeAdminPlayers } from "./TribeAdminPlayers";
import { TribeAdminRaceTicks } from "./TribeAdminRaceTicks";
import { TribeAdminResults } from "./TribeAdminResults";

// a race under way changes by the second
const refreshMs = { racing: 1000, else: 2000 };

async function copy(room: AdminRoomDebug): Promise<void> {
  try {
    await navigator.clipboard.writeText(getDebugText(room));
    showSuccessNotification("Copied the debug info", {
      customTitle: "Tribe admin",
    });
  } catch {
    showErrorNotification("Couldn't copy the debug info", {
      customTitle: "Tribe admin",
    });
  }
}

/**
 * What a room is up to, refreshed while open. Stays with its last data once
 * the room closed.
 */
export function TribeAdminRoomDetails(props: {
  roomId: string;
  onBack: () => void;
  onWatch: () => void;
  onClose: (name: string) => void;
  onKick: (player: AdminPlayer) => void;
}): JSXElement {
  const [room, setRoom] = createSignal<AdminRoomDebug>();
  const [error, setError] = createSignal<string>();
  let ref: HTMLDivElement | undefined;

  let isGone = false;
  const load = async (): Promise<void> => {
    if (document.hidden) return;
    try {
      const loaded = await getRoomDebug(props.roomId);
      if (isGone) return;
      setError(undefined);
      // new rows mid-click would lose the click
      if (ref?.querySelector("button:active")) return;
      setRoom(loaded);
    } catch (e) {
      if (!isGone) setError((e as Error).message);
    }
  };

  let timeout: ReturnType<typeof setTimeout> | undefined;
  const keepLoading = async (): Promise<void> => {
    await load();
    if (isGone) return;
    timeout = setTimeout(
      () => void keepLoading(),
      room()?.race !== undefined ? refreshMs.racing : refreshMs.else,
    );
  };
  onMount(() => void keepLoading());
  onCleanup(() => {
    clearTimeout(timeout);
    isGone = true;
  });

  return (
    <div
      ref={(el) => (ref = el)}
      class="grid gap-8 *:min-w-0"
      data-ui-element="tribeAdminRoomDetails"
    >
      <div class="flex flex-wrap items-center gap-x-6 gap-y-2">
        <Button
          variant="text"
          class="p-0"
          text="all rooms"
          fa={{ icon: "fa-arrow-left" }}
          onClick={props.onBack}
        />
        <div class="flex grow items-center gap-2">
          <RoomColor roomId={props.roomId} class="size-5" />
          <div class="text-xl wrap-anywhere text-text">
            {room()?.name}
            <span class="ml-2 text-xs text-sub">{props.roomId}</span>
          </div>
        </div>
        <Show when={room()}>
          {(loaded) => (
            <div class="flex flex-wrap gap-2">
              <Button
                text="copy debug info"
                onClick={() => void copy(loaded())}
              />
              <Button text="watch" onClick={props.onWatch} />
              <Button
                text="close room"
                onClick={() => props.onClose(loaded().name)}
              />
            </div>
          )}
        </Show>
      </div>
      <Show when={error()}>
        <div class="text-error" role="alert">
          {error()}
        </div>
      </Show>
      <Show when={room()}>
        {(loaded) => (
          <>
            <dl class="grid grid-cols-[auto_1fr] gap-x-6 gap-y-1 text-xs">
              <For each={getRoomFacts(loaded())}>
                {([label, value]) => (
                  <>
                    <dt class="text-sub">{label}</dt>
                    <dd class="m-0 wrap-anywhere text-text">{value}</dd>
                  </>
                )}
              </For>
            </dl>
            <TribeAdminPlayers
              hasDebugData
              players={loaded().players}
              now={loaded().now}
              onKick={props.onKick}
            />
            <Show when={loaded().race}>
              <section>
                <H3 text="race ticks" fa={{ icon: "fa-stopwatch" }} />
                <TribeAdminRaceTicks room={loaded()} />
              </section>
            </Show>
            <Show when={getResultPlayers(loaded()).length > 0}>
              <section>
                <H3 text="results" fa={{ icon: "fa-flag-checkered" }} />
                <TribeAdminResults players={getResultPlayers(loaded())} />
              </section>
            </Show>
            <Show when={loaded().chat}>
              {(messages) => (
                <section>
                  <H3 text="chat" fa={{ icon: "fa-comment-alt" }} />
                  <TribeAdminChat
                    roomId={props.roomId}
                    messages={messages()}
                    onSent={() => void load()}
                  />
                </section>
              )}
            </Show>
            <section>
              <H3 text="latest events" fa={{ icon: "fa-history" }} />
              <TribeAdminEvents events={loaded().events} />
            </section>
          </>
        )}
      </Show>
      <Show when={room() === undefined && error() === undefined}>
        <div class="text-sub">Loading...</div>
      </Show>
    </div>
  );
}
