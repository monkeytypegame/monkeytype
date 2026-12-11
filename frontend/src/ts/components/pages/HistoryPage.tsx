import type { Difficulty } from "@monkeytype/schemas/configs";
import type { Language } from "@monkeytype/schemas/languages";
import type { Mode } from "@monkeytype/schemas/shared";

import { For, JSXElement, Show, createMemo, createSignal } from "solid-js";

import { setConfig } from "../../config/setters";
import { getConfig } from "../../config/store";
import { navigate } from "../../router/navigate";
import * as Achievements from "../../test/engine/achievements";
import * as LetterStats from "../../test/engine/letter-stats";
import * as LocalResults from "../../test/engine/local-results";
import * as MissedMode from "../../test/engine/missed-mode";
import * as MissedWordsHistory from "../../test/engine/missed-words-history";
import { restartTest } from "../../test/test-logic";
import { getTheme } from "../../theme/state";
import { cn } from "../../utils/cn";
import { getLanguage } from "../../utils/json-data";
import { Button } from "../common/Button";
import { ChartJs } from "../common/ChartJs";
import { Fa } from "../common/Fa";
import { H2, H3 } from "../common/Headers";

const KEY_ROWS = ["qwertyuiop", "asdfghjkl", "zxcvbnm"];
const PAGE_SIZE = 50;

const round = (n: number, digits = 0): string => n.toFixed(digits);

function formatDuration(seconds: number): string {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = Math.round(seconds % 60);
  if (h > 0) return `${h}h ${m}m`;
  if (m > 0) return `${m}m ${s}s`;
  return `${s}s`;
}

const days = (n: number): string => `${n} ${n === 1 ? "day" : "days"}`;

const formatDate = (t: number): string =>
  new Date(t).toLocaleString(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  });

function describe(r: LocalResults.LocalResult): string {
  if (r.missedMode) return `practice ${r.mode2}`;
  if (r.mode === "custom" || r.mode === "zen") return r.mode;
  if (r.mode === "quote") return "quote";
  return `${r.mode} ${r.mode2}`;
}

/** Same settings as that result, fresh random words. */
async function retry(r: LocalResults.LocalResult): Promise<void> {
  await navigate({ to: "/" });
  if (r.missedMode) {
    if (MissedMode.start()) void restartTest();
    return;
  }
  MissedMode.stop();
  setConfig("language", r.language as Language);
  setConfig("punctuation", r.punctuation);
  setConfig("numbers", r.numbers);
  setConfig("difficulty", r.difficulty as Difficulty);
  setConfig("mode", r.mode as Mode);
  const amount = Number(r.mode2);
  if (r.mode === "time" && amount > 0) setConfig("time", amount);
  if (r.mode === "words" && amount > 0) setConfig("words", amount);
  void restartTest();
}

async function practiseWeakLetters(letters: string[]): Promise<void> {
  const language = await getLanguage(getConfig.language);
  const words = LetterStats.wordsForLetters(language.words, letters);
  await navigate({ to: "/" });
  if (MissedMode.start(words)) void restartTest();
}

async function practiseMissed(): Promise<void> {
  await navigate({ to: "/" });
  if (MissedMode.start()) void restartTest();
}

function Tile(props: { label: string; value: string }): JSXElement {
  return (
    <div class="grid gap-1 rounded bg-sub-alt p-4">
      <div class="text-sm text-sub">{props.label}</div>
      <div class="text-3xl text-main">{props.value}</div>
    </div>
  );
}

export function HistoryPage(): JSXElement {
  const results = LocalResults.results;
  const [shown, setShown] = createSignal(PAGE_SIZE);

  const newestFirst = createMemo(() => [...results()].reverse());
  const last10 = createMemo(() => newestFirst().slice(0, 10));
  const totalSeconds = createMemo(() =>
    results().reduce((a, r) => a + r.testDuration, 0),
  );
  const pbs = createMemo(() =>
    [...LocalResults.personalBests(results()).entries()].sort((a, b) =>
      a[0].localeCompare(b[0], undefined, { numeric: true }),
    ),
  );
  const byLanguage = createMemo(() =>
    LocalResults.groupStats(results(), (r) => r.language),
  );
  const byMode = createMemo(() => LocalResults.groupStats(results(), describe));
  const charTotals = createMemo(() =>
    results().reduce(
      (acc, r) => acc.map((v, i) => v + (r.charStats[i] ?? 0)),
      [0, 0, 0, 0],
    ),
  );
  const weak = createMemo(() => LetterStats.weakLetters(LetterStats.stats()));
  const missedTop = createMemo(() =>
    Object.entries(MissedWordsHistory.get())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 20),
  );
  const worstLetterRate = createMemo(() =>
    Math.max(
      0.0001,
      ...Object.values(LetterStats.stats()).map((e) =>
        LetterStats.errorRate(e),
      ),
    ),
  );

  // the chart shows the last 200 results, oldest on the left
  const chartResults = createMemo(() => results().slice(-200));

  return (
    <div class="content-grid grid gap-8">
      <section>
        <H2 fa={{ icon: "fa-chart-line" }} text="history" />
        <p class="text-sub">
          Every finished test is saved in this browser only. Clearing site data
          removes it.
        </p>
      </section>

      <Show
        when={results().length > 0}
        fallback={
          <section class="text-sub">
            No results yet. Finish a test and it will show up here.
          </section>
        }
      >
        <section class="grid grid-cols-2 gap-4 md:grid-cols-4">
          <Tile label="tests completed" value={`${results().length}`} />
          <Tile label="time typing" value={formatDuration(totalSeconds())} />
          <Tile
            label="best wpm"
            value={round(Math.max(...results().map((r) => r.wpm)))}
          />
          <Tile
            label="avg wpm (last 10)"
            value={round(LocalResults.average(last10().map((r) => r.wpm)))}
          />
          <Tile
            label="avg accuracy"
            value={`${round(LocalResults.average(results().map((r) => r.acc)), 1)}%`}
          />
          <Tile
            label="avg consistency"
            value={`${round(LocalResults.average(results().map((r) => r.consistency)), 1)}%`}
          />
          <Tile
            label="current streak"
            value={days(LocalResults.currentStreak(results()))}
          />
          <Tile
            label="longest streak"
            value={days(LocalResults.longestStreak(results()))}
          />
        </section>

        <section class="h-80">
          <ChartJs
            name="TypoTypeHistory"
            type="line"
            data={{
              labels: chartResults().map((_, i) => `${i + 1}`),
              datasets: [
                {
                  label: "wpm",
                  yAxisID: "wpm",
                  data: chartResults().map((r) => r.wpm),
                  borderColor: getTheme().main,
                  backgroundColor: getTheme().main,
                  fill: false,
                  pointRadius: 2,
                  tension: 0.3,
                },
                {
                  label: "accuracy",
                  yAxisID: "acc",
                  data: chartResults().map((r) => r.acc),
                  borderColor: getTheme().sub,
                  backgroundColor: getTheme().sub,
                  fill: false,
                  pointRadius: 1,
                  tension: 0.3,
                },
              ],
            }}
            options={{
              responsive: true,
              maintainAspectRatio: false,
              interaction: { mode: "index", intersect: false },
              plugins: { legend: { display: true } },
              scales: {
                x: { display: false },
                wpm: {
                  axis: "y",
                  position: "left",
                  beginAtZero: true,
                  title: { display: true, text: "wpm" },
                },
                acc: {
                  axis: "y",
                  position: "right",
                  max: 100,
                  title: { display: true, text: "accuracy" },
                  grid: { display: false },
                },
              },
            }}
          />
        </section>

        <section class="grid gap-8 md:grid-cols-2">
          <div>
            <H3 fa={{ icon: "fa-crown" }} text="personal bests" />
            <table class="w-full">
              <thead class="text-sm text-sub">
                <tr>
                  <td>test</td>
                  <td>wpm</td>
                  <td>acc</td>
                  <td>date</td>
                </tr>
              </thead>
              <tbody>
                <For each={pbs()}>
                  {([key, r]) => (
                    <tr>
                      <td>{key}</td>
                      <td class="text-main">{round(r.wpm, 1)}</td>
                      <td>{round(r.acc, 1)}%</td>
                      <td class="text-sm text-sub">
                        {formatDate(r.timestamp)}
                      </td>
                    </tr>
                  )}
                </For>
              </tbody>
            </table>
          </div>
          <div>
            <H3 fa={{ icon: "fa-calculator" }} text="characters" />
            <table class="w-full">
              <tbody>
                <tr>
                  <td>correct</td>
                  <td class="text-main">{charTotals()[0]}</td>
                </tr>
                <tr>
                  <td>incorrect</td>
                  <td>{charTotals()[1]}</td>
                </tr>
                <tr>
                  <td>extra</td>
                  <td>{charTotals()[2]}</td>
                </tr>
                <tr>
                  <td>missed</td>
                  <td>{charTotals()[3]}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>

        <section class="grid gap-8 md:grid-cols-2">
          <StatsTable title="by test" icon="fa-list" rows={byMode()} />
          <StatsTable title="by language" icon="fa-globe" rows={byLanguage()} />
        </section>
      </Show>

      <section>
        <H3 fa={{ icon: "fa-keyboard" }} text="weak letters" />
        <Show
          when={weak().length > 0}
          fallback={
            <p class="text-sub">
              Type a few more tests to find your weak letters.
            </p>
          }
        >
          <div class="grid w-max gap-2">
            <For each={KEY_ROWS}>
              {(row, i) => (
                <div
                  class="flex gap-2"
                  style={{ "margin-left": `${i() * 1.2}em` }}
                >
                  <For each={row.split("")}>
                    {(letter) => {
                      const entry = () => LetterStats.stats()[letter];
                      const pct = () =>
                        Math.round(
                          (LetterStats.errorRate(entry()) / worstLetterRate()) *
                            100,
                        );
                      return (
                        <div
                          class="grid h-12 w-12 place-items-center rounded"
                          style={{
                            background: `color-mix(in srgb, var(--error-color) ${pct()}%, var(--sub-alt-color))`,
                          }}
                          title={`${letter}: ${entry()?.[1] ?? 0} mistakes in ${entry()?.[0] ?? 0} presses (${round(LetterStats.errorRate(entry()) * 100, 1)}%)`}
                        >
                          {letter}
                        </div>
                      );
                    }}
                  </For>
                </div>
              )}
            </For>
          </div>
          <p class="mt-4">
            Weakest: <span class="text-main">{weak().join(" ")}</span>
          </p>
          <Button
            class="mt-2"
            text="practice weak letters"
            fa={{ icon: "fa-dumbbell" }}
            onClick={() => void practiseWeakLetters(weak())}
          />
        </Show>
      </section>

      <section>
        <H3 fa={{ icon: "fa-crosshairs" }} text="most missed words" />
        <Show
          when={missedTop().length > 0}
          fallback={<p class="text-sub">No missed words yet.</p>}
        >
          <div class="flex flex-wrap gap-2">
            <For each={missedTop()}>
              {([word, count]) => (
                <span class="rounded bg-sub-alt px-2 py-1">
                  {word} <span class="text-sub">{count}</span>
                </span>
              )}
            </For>
          </div>
          <Button
            class="mt-2"
            text="practice missed words"
            fa={{ icon: "fa-crosshairs" }}
            onClick={() => void practiseMissed()}
          />
        </Show>
      </section>

      <section>
        <H3
          fa={{ icon: "fa-trophy" }}
          text={`achievements ${Object.keys(Achievements.unlocked()).length}/${Achievements.ACHIEVEMENTS.length}`}
        />
        <div class="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
          <For each={Achievements.ACHIEVEMENTS}>
            {(a) => {
              const at = () => Achievements.unlocked()[a.id];
              return (
                <div
                  class={cn("flex items-center gap-3 rounded bg-sub-alt p-3", {
                    "opacity-40": at() === undefined,
                  })}
                >
                  <Fa
                    icon={
                      at() === undefined ? "fa-lock" : (a.icon as "fa-lock")
                    }
                    class={at() === undefined ? "text-sub" : "text-main"}
                  />
                  <div>
                    <div>{a.name}</div>
                    <div class="text-sm text-sub">{a.description}</div>
                  </div>
                </div>
              );
            }}
          </For>
        </div>
      </section>

      <Show when={results().length > 0}>
        <section>
          <H3 fa={{ icon: "fa-history" }} text="results" />
          <table class="w-full">
            <thead class="text-sm text-sub">
              <tr>
                <td>date</td>
                <td>test</td>
                <td>language</td>
                <td>wpm</td>
                <td>raw</td>
                <td>acc</td>
                <td>consistency</td>
                <td></td>
              </tr>
            </thead>
            <tbody>
              <For each={newestFirst().slice(0, shown())}>
                {(r) => (
                  <tr>
                    <td class="text-sm text-sub">{formatDate(r.timestamp)}</td>
                    <td>
                      {describe(r)}
                      {r.punctuation ? " @" : ""}
                      {r.numbers ? " #" : ""}
                    </td>
                    <td>{r.language.replace(/_/g, " ")}</td>
                    <td class="text-main">{round(r.wpm, 1)}</td>
                    <td>{round(r.rawWpm, 1)}</td>
                    <td>{round(r.acc, 1)}%</td>
                    <td>{round(r.consistency, 1)}%</td>
                    <td>
                      <Button
                        variant="text"
                        fa={{ icon: "fa-redo" }}
                        text="retry"
                        onClick={() => void retry(r)}
                      />
                    </td>
                  </tr>
                )}
              </For>
            </tbody>
          </table>
          <Show when={shown() < results().length}>
            <Button
              class="mt-2"
              text="load more"
              onClick={() => setShown(shown() + PAGE_SIZE)}
            />
          </Show>
        </section>
      </Show>
    </div>
  );
}

function StatsTable(props: {
  title: string;
  icon: "fa-list" | "fa-globe";
  rows: LocalResults.GroupStats[];
}): JSXElement {
  return (
    <div>
      <H3 fa={{ icon: props.icon }} text={props.title} />
      <table class="w-full">
        <thead class="text-sm text-sub">
          <tr>
            <td></td>
            <td>tests</td>
            <td>avg</td>
            <td>best</td>
            <td>acc</td>
            <td>time</td>
          </tr>
        </thead>
        <tbody>
          <For each={props.rows}>
            {(row) => (
              <tr>
                <td>{row.key.replace(/_/g, " ")}</td>
                <td>{row.count}</td>
                <td class="text-main">{round(row.avgWpm)}</td>
                <td>{round(row.bestWpm)}</td>
                <td>{round(row.avgAcc, 1)}%</td>
                <td class="text-sm text-sub">{formatDuration(row.seconds)}</td>
              </tr>
            )}
          </For>
        </tbody>
      </table>
    </div>
  );
}
