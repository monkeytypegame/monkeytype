import { ChartJs } from "@frontend/components/common/ChartJs";
import { getTheme } from "@frontend/theme/state";
import { ResultMinified } from "@monkeytype/schemas/results";
import { createMemo, createSignal, For, JSXElement } from "solid-js";

import { Button } from "../../components/Button";
import { getMinutesPerHour } from "../../lib/timeline";

const DAY = 24 * 60 * 60 * 1000;
const RANGES = [1, 3, 7, 30];

const formatUtcHour = (value: number): string =>
  new Date(value).toISOString().slice(5, 16).replace("T", " ");

/** Shows when somebody types, for example without ever sleeping. */
export function TypingTimeline(props: {
  results: ResultMinified[];
}): JSXElement {
  const [days, setDays] = createSignal(7);
  const points = createMemo(() => {
    const newest = props.results.reduce(
      (max, it) => Math.max(max, it.timestamp),
      0,
    );
    return getMinutesPerHour(props.results, newest - days() * DAY);
  });

  return (
    <div class="grid gap-2">
      <div class="flex flex-wrap items-center gap-2 text-xs text-sub">
        minutes typed per hour (UTC, loaded results)
        <div class="ml-auto flex gap-1">
          <For each={RANGES}>
            {(range) => (
              <Button
                variant="text"
                text={`${range}d`}
                active={days() === range}
                onClick={() => setDays(range)}
              />
            )}
          </For>
        </div>
      </div>
      <div class="h-40">
        <ChartJs
          name="typingTimeline"
          type="bar"
          data={{
            labels: points().map((it) => formatUtcHour(it.x)),
            datasets: [
              {
                data: points().map((it) => it.y),
                backgroundColor: getTheme().main,
                barPercentage: 1,
                categoryPercentage: 0.9,
              },
            ],
          }}
          options={{
            maintainAspectRatio: false,
            interaction: { mode: "index", intersect: false },
            plugins: { legend: { display: false } },
            scales: {
              x: { ticks: { maxRotation: 0, autoSkipPadding: 20 } },
              y: { min: 0, suggestedMax: 60 },
            },
          }}
        />
      </div>
    </div>
  );
}
