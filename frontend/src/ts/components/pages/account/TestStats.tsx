import { Accessor, JSXElement, Show } from "solid-js";

import {
  ResultsQueryState,
  ResultStats,
  useResultStatsLiveQuery,
} from "../../../collections/results";
import { getConfig } from "../../../config/store";
import { secondsToString } from "../../../utils/date-and-time";
import { formatPercentage, formatTypingSpeed } from "../../../utils/format";
import AsyncContent from "../../common/AsyncContent";
import { Fa } from "../../common/Fa";

export function TestStats(props: {
  queryState: Accessor<ResultsQueryState | undefined>;
}): JSXElement {
  const formatWpm = (val: number): string => formatTypingSpeed(val);
  const formatPercent = (val: number): string => formatPercentage(val);

  const statsQuery = useResultStatsLiveQuery(() => props.queryState());
  const last10StatsQuery = useResultStatsLiveQuery(() => props.queryState(), {
    lastTen: true,
  });

  const stats = () => statsQuery()[0];
  const last10 = () => last10StatsQuery()[0];

  return (
    <AsyncContent collections={{ statsQuery, last10StatsQuery }}>
      {() => (
        <Show
          when={
            stats() !== undefined &&
            last10() !== undefined &&
            ([stats() as ResultStats, last10() as ResultStats] as const)
          }
        >
          {(data) => {
            const currentStats = (): ResultStats => data()[0];
            const currentLast10 = (): ResultStats => data()[1];

            return (
              <>
                <div class="flex items-center justify-center text-sub">
                  estimated words typed{" "}
                  <span class="p-5 text-5xl text-text lg:text-5xl">
                    {currentStats().words}
                  </span>
                </div>
                <div class="grid grid-cols-3 gap-4">
                  <Stat
                    header="tests started"
                    value={currentStats().restarted + currentStats().completed}
                  />
                  <div>
                    <div class="text-sub">
                      tests completed{" "}
                      <span
                        data-balloon-length="xlarge"
                        data-balloon-pos="up"
                        aria-label="Due to the increasing number of results in the database, you can now only see your last 1000 results in detail. Total time spent typing, started and completed tests stats will still be up to date at the top of the page, above the filters."
                        role="alertdialog"
                      >
                        <Fa icon="fa-question-circle" />
                      </span>
                    </div>
                    <div class="text-2xl leading-[1.1] md:text-3xl lg:text-5xl">
                      {currentStats().completed}(
                      {currentStats().completed + currentStats().restarted > 0
                        ? Math.floor(
                            (currentStats().completed /
                              (currentStats().completed +
                                currentStats().restarted)) *
                              100,
                          )
                        : 0}
                      %)
                    </div>
                    <div class="text-xs">
                      {currentStats().completed > 0
                        ? (
                            currentStats().restarted / currentStats().completed
                          ).toFixed(1)
                        : "0.0"}{" "}
                      restarts per completed test
                    </div>
                  </div>

                  <Stat
                    header="time typing"
                    value={currentStats().timeTyping}
                    formatter={(val) =>
                      secondsToString(Math.round(val), true, true)
                    }
                  />

                  <Stat
                    header={`highest ${getConfig.typingSpeedUnit}`}
                    value={currentStats().maxWpm}
                    formatter={formatWpm}
                  />
                  <Stat
                    header={`average ${getConfig.typingSpeedUnit}`}
                    value={currentStats().avgWpm}
                    formatter={formatWpm}
                  />
                  <Stat
                    header={`average ${getConfig.typingSpeedUnit} (last 10 tests)`}
                    value={currentLast10().avgWpm}
                    formatter={formatWpm}
                  />

                  <Stat
                    header={`highest raw ${getConfig.typingSpeedUnit}`}
                    value={currentStats().maxRaw}
                    formatter={formatWpm}
                  />
                  <Stat
                    header={`average raw ${getConfig.typingSpeedUnit}`}
                    value={currentStats().avgRaw}
                    formatter={formatWpm}
                  />
                  <Stat
                    header={`average raw ${getConfig.typingSpeedUnit} (last 10 tests)`}
                    value={currentLast10().avgRaw}
                    formatter={formatWpm}
                  />

                  <Stat
                    header={`highest acc`}
                    value={currentStats().maxAcc}
                    formatter={formatPercent}
                  />
                  <Stat
                    header={`average acc`}
                    value={currentStats().avgAcc}
                    formatter={formatPercent}
                  />
                  <Stat
                    header={`average acc (last 10 tests)`}
                    value={currentLast10().avgAcc}
                    formatter={formatPercent}
                  />

                  <Stat
                    header={`highest consistency`}
                    value={currentStats().maxConsistency}
                    formatter={formatPercent}
                  />
                  <Stat
                    header={`average consistency`}
                    value={currentStats().avgConsistency}
                    formatter={formatPercent}
                  />
                  <Stat
                    header={`average consistency (last 10 tests)`}
                    value={currentLast10().avgConsistency}
                    formatter={formatPercent}
                  />
                </div>
              </>
            );
          }}
        </Show>
      )}
    </AsyncContent>
  );
}

function Stat(options: {
  header: string;
  value: number | undefined;
  formatter?: (value: number) => string;
}): JSXElement {
  return (
    <div>
      <div class="text-sub">{options.header}</div>

      <div class="text-2xl leading-[1.1] md:text-3xl lg:text-5xl">
        <Show when={options.value !== undefined}>
          {options.formatter !== undefined
            ? options.formatter(options.value ?? -1)
            : options.value}
        </Show>
      </div>
    </div>
  );
}
