import { PersonalBest, PersonalBests } from "@monkeytype/schemas/shared";
import {
  RankAndCount,
  UserProfile as UserProfileType,
} from "@monkeytype/schemas/users";
import { formatDate } from "date-fns/format";
import { createMemo, For, JSXElement, Show } from "solid-js";

import { getConfig } from "../../../config/store";
import { showPbTablesModal } from "../../../states/pb-tables-modal";
import {
  getTestActivity,
  toTestActivityDays,
  TestActivityDay,
} from "../../../states/test-activity";
import {
  formatAccuracy,
  formatPercentage,
  formatRank,
  formatTypingSpeed,
} from "../../../utils/format";
import { formatTopPercentage } from "../../../utils/misc";
import { DeepReadonly } from "../../../utils/types";
import { Button } from "../../common/Button";
import { ActivityCalendar } from "./ActivityCalendar";
import { UserDetails } from "./UserDetails";

export function UserProfile(props: {
  profile: DeepReadonly<UserProfileType>;
  isAccountPage?: true;
}): JSXElement {
  // the account page follows the live activity state (this session's tests,
  // past years merged in on demand); a profile uses its downloaded days
  const days = createMemo<TestActivityDay[] | undefined>(() =>
    props.isAccountPage
      ? getTestActivity()
      : props.profile.testActivity !== undefined
        ? toTestActivityDays(props.profile.testActivity)
        : undefined,
  );
  return (
    <div class="grid w-full gap-8">
      <UserDetails
        profile={props.profile}
        isAccountPage={props.isAccountPage}
      />
      <Show when={!props.profile.banned && !props.profile.lbOptOut}>
        <LeaderboardPosition
          top15={props.profile.allTimeLbs?.time?.["15"]?.["english"]}
          top60={props.profile.allTimeLbs?.time?.["60"]?.["english"]}
        />
      </Show>
      <div class="grid grid-cols-1 gap-8 lg:grid-cols-2">
        <PbCard
          mode="time"
          mode2={["15", "30", "60", "120"]}
          pbs={props.profile.personalBests.time}
          isAccountPage={props.isAccountPage}
        />
        <PbCard
          mode="words"
          mode2={["10", "25", "50", "100"]}
          pbs={props.profile.personalBests.words}
          isAccountPage={props.isAccountPage}
        />
      </div>
      <Show when={props.profile.lbOptOut}>
        <span class="text-center text-xs text-sub">
          Note: This account has opted out of the leaderboards, meaning their
          results aren&apos;t verified by the anticheat system and may not be
          legitimate.
        </span>
      </Show>

      <ActivityCalendar days={days()} isAccountPage={props.isAccountPage} />
    </div>
  );
}

function LeaderboardPosition(props: {
  top15?: RankAndCount;
  top60?: RankAndCount;
}): JSXElement {
  return (
    <Show when={props.top15 !== undefined || props.top60 !== undefined}>
      <div class="grid w-full grid-cols-1 items-center gap-4 rounded bg-sub-alt p-4 text-sub md:grid-cols-2 lg:grid-cols-3">
        <span class="text-center md:col-span-2 lg:col-span-1">
          All-Time English Leaderboards
        </span>
        <Show when={props.top15 !== undefined}>
          <div class="grid grid-cols-2 gap-x-4">
            <div class="justify-self-end">15 seconds</div>
            <div class="row-span-2 text-3xl text-text">
              {formatRank(props.top15?.rank)}
            </div>
            <div class="justify-self-end text-xs">
              {formatTopPercentage(props.top15)}
            </div>
          </div>
        </Show>
        <Show when={props.top60 !== undefined}>
          <div class="grid grid-cols-2 gap-x-4">
            <div class="justify-self-end">60 seconds</div>
            <div class="row-span-2 text-3xl text-text">
              {formatRank(props.top60?.rank)}
            </div>
            <div class="justify-self-end text-xs">
              {formatTopPercentage(props.top60)}
            </div>
          </div>
        </Show>
      </div>
    </Show>
  );
}

function PbCard<M extends "time" | "words">(props: {
  mode: M;
  mode2: string[];
  pbs: DeepReadonly<PersonalBests[M]>;
  isAccountPage?: true;
}): JSXElement {
  const bests = createMemo(() =>
    props.mode2.map((mode) => {
      const pbArray = props.pbs[mode] ?? [];

      const best = pbArray.reduce<DeepReadonly<PersonalBest> | undefined>(
        (max, current) => (current.wpm > (max?.wpm ?? 0) ? current : max),
        undefined,
      );

      return {
        mode2: mode,
        pb: best,
      };
    }),
  );

  return (
    <div class="grid grid-cols-[1fr_minmax(0,2rem)] rounded bg-sub-alt">
      <div class="grid grid-cols-2 gap-8 p-4 md:grid-cols-4">
        <For each={bests()}>
          {(item) => (
            <div class="group grid items-center">
              <div
                class={
                  item.pb !== undefined
                    ? "col-start-1 row-start-1 text-center transition-opacity group-hover:opacity-0"
                    : "col-start-1 row-start-1 text-center"
                }
              >
                <div class="text-xs text-sub">
                  {item.mode2} {props.mode === "time" ? "seconds" : "words"}
                </div>
                <div class="text-4xl">
                  {formatTypingSpeed(item.pb?.wpm, {
                    showDecimalPlaces: false,
                  })}
                </div>
                <div class="text-xl opacity-75">
                  {formatAccuracy(item.pb?.acc, {
                    showDecimalPlaces: false,
                  })}
                </div>
              </div>

              <Show when={item.pb !== undefined}>
                <div class="col-start-1 row-start-1 grid bg-sub-alt text-center text-xs opacity-0 transition-opacity group-hover:opacity-100">
                  <div class="text-sub">
                    {item.mode2} {props.mode === "time" ? "seconds" : "words"}
                  </div>
                  <div>
                    {formatTypingSpeed(item.pb?.wpm)}{" "}
                    {getConfig.typingSpeedUnit}
                  </div>
                  <div>{formatTypingSpeed(item.pb?.raw)} raw</div>
                  <div>{formatAccuracy(item.pb?.acc)} acc</div>
                  <div>{formatPercentage(item.pb?.consistency)} con</div>
                  <div class="text-sub">
                    {formatDate(item.pb?.timestamp ?? 0, "dd MMM yyyy")}
                  </div>
                </div>
              </Show>
            </div>
          )}
        </For>
      </div>
      <Show when={props.isAccountPage}>
        <div class="flex h-full flex-col">
          <Button
            balloon={{ text: "Show all personal bests", position: "left" }}
            class="h-full rounded-none rounded-r text-sub hover:text-bg"
            fa={{ icon: "fa-ellipsis-v" }}
            onClick={() => showPbTablesModal(props.mode)}
          />
        </div>
      </Show>
    </div>
  );
}
