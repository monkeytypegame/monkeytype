import { createColumnHelper } from "@tanstack/solid-table";
import {
  createMemo,
  createSignal,
  JSXElement,
  onCleanup,
  Show,
} from "solid-js";
import { createStore } from "solid-js/store";
import { debounce } from "throttle-debounce";

import { hideModal } from "../../states/modals";
import { showErrorNotification } from "../../states/notifications";
import {
  filterRooms,
  getMatchText,
  getModifierTexts,
  getRoomStatus,
  getTestText,
  isRoomFull,
  MAX_CUSTOM_ROOM_SIZE,
  noRoomFilters,
  type RoomFilters,
} from "../../tribe/public-rooms";
import { joinRoom } from "../../tribe/tribe";
import TribeSocket from "../../tribe/tribe-socket";
import { PublicRoomData } from "../../tribe/types";
import { getLanguageDisplayString } from "../../utils/strings";
import { AnimatedModal } from "../common/AnimatedModal";
import { Button } from "../common/Button";
import SlimSelect from "../common/SlimSelect";
import {
  DataTable,
  DataTableColumnDef,
  DataTableFeatures,
} from "../common/table/DataTable";

const modalId = "TribeBrowsePublicRooms";
const searchDebounceMs = 300;
const refreshMs = 5000;
// rows can move on a refresh: not under a mouse about to click one
const refreshAfterMouseMoveMs = 2000;

const modeOptions = [
  { value: "any", text: "any mode" },
  ...["time", "words", "quote", "zen", "custom"].map((mode) => ({
    value: mode,
    text: mode,
  })),
];

const matchOptions = [
  { value: "any", text: "any match" },
  { value: "single", text: "single race" },
  { value: "firstTo", text: "first to" },
  { value: "health", text: "health" },
];

const noWrap = { class: "whitespace-nowrap" };

const columns = getColumns();

function join(room: PublicRoomData): void {
  joinRoom(room.id, true);
  hideModal(modalId);
}

/**
 * The public rooms as a table to sort and filter. The search is the server's:
 * it covers every room, the rest works on the rooms it sent. Refreshes itself
 * while open.
 */
export function TribeBrowsePublicRoomsModal(): JSXElement {
  const [rooms, setRooms] = createSignal<PublicRoomData[]>([]);
  // the first answer since opening is in
  const [hasLoaded, setHasLoaded] = createSignal(false);
  const [search, setSearch] = createSignal("");
  const [filters, setFilters] = createStore<RoomFilters>({ ...noRoomFilters });

  let listRef: HTMLDivElement | undefined;
  let latestLoad = 0;
  let isLoading = false;
  const load = (options?: { quiet: boolean }): void => {
    const thisLoad = ++latestLoad;
    isLoading = true;
    void TribeSocket.out.room.getPublicRooms(0, search().trim()).then(
      (response) => {
        // a later search is on its way
        if (thisLoad !== latestLoad) return;
        isLoading = false;
        setHasLoaded(true);
        // rate limited: keeps the rooms
        if (response.rooms !== undefined) setRooms(response.rooms);
      },
      () => {
        if (thisLoad !== latestLoad) return;
        isLoading = false;
        // the next refresh tries again
        if (options?.quiet) return;
        showErrorNotification("Couldn't load the public rooms", {
          customTitle: "Tribe",
        });
      },
    );
  };
  // oxlint-disable-next-line solid/reactivity -- called from the search input
  const loadSearch = debounce(searchDebounceMs, () => load());

  let lastMouseMove = -Infinity;
  let refreshInterval: ReturnType<typeof setInterval> | undefined;
  const refresh = (): void => {
    if (isLoading || document.hidden) return;
    if (performance.now() - lastMouseMove < refreshAfterMouseMoveMs) return;
    // a refresh replaces the rows, and with them a focused join button
    if (listRef?.querySelector("tbody:focus-within")) return;
    load({ quiet: true });
  };
  const stop = (): void => {
    clearInterval(refreshInterval);
    loadSearch.cancel();
  };
  onCleanup(stop);

  const shownRooms = createMemo(() => filterRooms(rooms(), filters));

  // the same after a refresh without new languages, for an open dropdown
  const languages = createMemo(
    () => {
      const all = new Set(rooms().map((room) => room.config.language));
      // stays selected while no room has it
      if (filters.language !== "any") all.add(filters.language);
      return [...all].sort();
    },
    undefined,
    { equals: (a, b) => a.join() === b.join() },
  );
  const languageOptions = createMemo(() => [
    { value: "any", text: "any language" },
    ...languages().map((language) => ({
      value: language,
      text: getLanguageDisplayString(language),
    })),
  ]);

  return (
    <AnimatedModal
      id={modalId}
      title="Public rooms"
      modalClass="h-[80vh] max-w-5xl grid-rows-[auto_auto_1fr_auto]"
      beforeShow={() => {
        load();
        clearInterval(refreshInterval);
        refreshInterval = setInterval(refresh, refreshMs);
      }}
      afterHide={() => {
        stop();
        latestLoad++;
        isLoading = false;
        setHasLoaded(false);
        setRooms([]);
        setSearch("");
        setFilters({ ...noRoomFilters });
      }}
    >
      <div class="grid grid-cols-2 items-center gap-2 md:grid-cols-[2fr_1fr_1fr_1fr_auto]">
        <input
          type="text"
          class="max-md:col-span-2"
          placeholder="search by name or code"
          aria-label="Search rooms"
          value={search()}
          onInput={(e) => {
            setSearch(e.currentTarget.value);
            loadSearch();
          }}
        />
        <SlimSelect
          appendTo="container"
          settings={{ showSearch: false }}
          options={modeOptions}
          selected={filters.mode}
          onChange={(value) =>
            setFilters("mode", (value ?? "any") as RoomFilters["mode"])
          }
        />
        <SlimSelect
          appendTo="container"
          options={languageOptions()}
          selected={filters.language}
          onChange={(value) =>
            setFilters("language", (value ?? "any") as RoomFilters["language"])
          }
        />
        <SlimSelect
          appendTo="container"
          settings={{ showSearch: false }}
          options={matchOptions}
          selected={filters.match}
          onChange={(value) =>
            setFilters("match", (value ?? "any") as RoomFilters["match"])
          }
        />
        <Button
          text="in lobby"
          active={filters.onlyJoinable}
          balloon={{ text: "Only rooms not racing, with a free place" }}
          onClick={() => setFilters("onlyJoinable", (it) => !it)}
        />
      </div>
      <div
        ref={(el) => (listRef = el)}
        class="min-h-0 overflow-y-auto"
        onMouseMove={() => (lastMouseMove = performance.now())}
      >
        <DataTable
          id="tribePublicRooms"
          columns={columns}
          data={shownRooms()}
          class="[&_thead]:sticky [&_thead]:top-0 [&_thead]:z-1 [&_thead]:bg-bg"
          bodyCellClass="text-xs"
          noDataRow={{
            content: !hasLoaded()
              ? "Loading..."
              : rooms().length > 0 || search().trim() !== ""
                ? "No rooms match your filters"
                : "No public rooms right now. Create one!",
          }}
        />
      </div>
      <div class="text-xs text-sub">
        {shownRooms().length}
        <Show when={shownRooms().length !== rooms().length}>
          {" "}
          of {rooms().length}
        </Show>{" "}
        {rooms().length === 1 ? "room" : "rooms"}
      </div>
    </AnimatedModal>
  );
}

function getColumns(): DataTableColumnDef<PublicRoomData>[] {
  const defineColumn = createColumnHelper<DataTableFeatures, PublicRoomData>()
    .accessor;
  return [
    // the room's code is hex, so it doubles as its color
    defineColumn("id", {
      id: "color",
      header: "",
      enableSorting: false,
      cell: (info) => (
        <div
          class="size-4 rounded-full border-2 border-bg"
          style={{ "background-color": `#${info.getValue()}` }}
        ></div>
      ),
      meta: { cellMeta: { class: "w-0 pr-0" } },
    }),
    defineColumn((room) => room.name.toLowerCase(), {
      id: "name",
      header: "name",
      cell: (info) => (
        <>
          <div class="text-sm wrap-anywhere text-text">
            {info.row.original.name}
          </div>
          {/* no room for its column */}
          <div class="text-sub sm:hidden">
            {getTestText(info.row.original.config)}
          </div>
        </>
      ),
      meta: { cellMeta: { class: "max-sm:w-full" } },
    }),
    defineColumn("size", {
      header: "players",
      sortDescFirst: true,
      cell: ({ getValue }) => `${getValue()}/${MAX_CUSTOM_ROOM_SIZE}`,
    }),
    defineColumn((room) => getTestText(room.config), {
      id: "mode",
      header: "mode",
      cell: (info) => (
        <>
          <div>{info.getValue()}</div>
          <div class="text-sub">
            {getModifierTexts(info.row.original.config).join(", ")}
          </div>
        </>
      ),
      meta: { breakpoint: "sm" },
    }),
    defineColumn((room) => getLanguageDisplayString(room.config.language), {
      id: "language",
      header: "language",
      meta: { breakpoint: "sm", cellMeta: noWrap },
    }),
    defineColumn((room) => getMatchText(room.tribeMode), {
      id: "match",
      header: "match",
      meta: { breakpoint: "md", cellMeta: noWrap },
    }),
    defineColumn((room) => getRoomStatus(room.state), {
      id: "status",
      header: "status",
      meta: { breakpoint: "sm", cellMeta: noWrap },
    }),
    defineColumn("id", {
      id: "join",
      header: "",
      enableSorting: false,
      cell: (info) => (
        <Button
          text={isRoomFull(info.row.original) ? "full" : "join"}
          disabled={isRoomFull(info.row.original)}
          // odd rows have the button's own background
          class="px-4 max-sm:px-2 [tr:nth-child(odd)_&]:[--themable-button-bg:var(--bg-color)]"
          onClick={() => join(info.row.original)}
        />
      ),
      meta: { align: "right", cellMeta: { class: "max-sm:pl-0" } },
    }),
  ];
}
