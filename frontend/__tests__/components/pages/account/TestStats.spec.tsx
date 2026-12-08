import { render, screen } from "@solidjs/testing-library";
import { Accessor, createSignal } from "solid-js";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type {
  ResultsQueryState,
  ResultStats,
} from "../../../../src/ts/collections/results";

const { useResultStatsLiveQueryMock } = vi.hoisted(() => ({
  useResultStatsLiveQueryMock: vi.fn(),
}));

vi.mock("../../../../src/ts/collections/results", () => ({
  useResultStatsLiveQuery: useResultStatsLiveQueryMock,
}));

import { TestStats } from "../../../../src/ts/components/pages/account/TestStats";

function makeStats(overrides: Partial<ResultStats> = {}): ResultStats {
  return {
    words: 500,
    restarted: 2,
    completed: 10,
    timeTyping: 65,
    maxWpm: 120,
    avgWpm: 95,
    maxRaw: 130,
    avgRaw: 102,
    maxAcc: 99,
    avgAcc: 96,
    maxConsistency: 88,
    avgConsistency: 81,
    ...overrides,
  };
}

function createMockCollection(
  accessor: Accessor<ResultStats[]>,
): Accessor<ResultStats[]> & { isLoading: boolean; isError: boolean } {
  return Object.assign(() => accessor(), {
    isLoading: false,
    isError: false,
  });
}

describe("TestStats", () => {
  const [queryState] = createSignal<ResultsQueryState | undefined>(undefined);
  let setStatsRows: (rows: ResultStats[]) => void;
  let setLast10Rows: (rows: ResultStats[]) => void;

  beforeEach(() => {
    const [statsRows, _setStatsRows] = createSignal<ResultStats[]>([
      makeStats(),
    ]);
    const [last10Rows, _setLast10Rows] = createSignal<ResultStats[]>([
      makeStats({
        avgWpm: 98,
        avgRaw: 106,
        avgAcc: 97,
        avgConsistency: 84,
      }),
    ]);
    setStatsRows = _setStatsRows;
    setLast10Rows = _setLast10Rows;

    useResultStatsLiveQueryMock
      .mockReset()
      .mockImplementation(
        (
          _qs: Accessor<ResultsQueryState | undefined>,
          opts?: { lastTen?: true },
        ) => createMockCollection(opts?.lastTen ? last10Rows : statsRows),
      );
  });

  it("renders initial aggregate and last-10 stats", () => {
    render(() => <TestStats queryState={queryState} />);

    expect(screen.getByText("500")).toBeInTheDocument();
    expect(screen.getByText("12")).toBeInTheDocument();
    expect(screen.getByText("10(83%)")).toBeInTheDocument();
    expect(screen.getByText("00:01:05")).toBeInTheDocument();
    expect(screen.getByText("120")).toBeInTheDocument();
    expect(screen.getByText("95")).toBeInTheDocument();
    expect(screen.getByText("98")).toBeInTheDocument();
    expect(screen.getByText("96%")).toBeInTheDocument();
    expect(screen.getByText("97%")).toBeInTheDocument();
  });

  it("updates time typing and all stats across repeated non-empty filter changes", () => {
    render(() => <TestStats queryState={queryState} />);
    expect(screen.getByText("00:01:05")).toBeInTheDocument();
    expect(screen.getByText("500")).toBeInTheDocument();

    // First non-empty filter change
    setStatsRows([
      makeStats({
        words: 900,
        restarted: 1,
        completed: 19,
        timeTyping: 125,
        maxWpm: 140,
        avgWpm: 110,
        maxRaw: 145,
        avgRaw: 115,
        maxAcc: 100,
        avgAcc: 98,
        maxConsistency: 92,
        avgConsistency: 86,
      }),
    ]);
    setLast10Rows([
      makeStats({
        avgWpm: 112,
        avgRaw: 118,
        avgAcc: 99,
        avgConsistency: 89,
      }),
    ]);

    expect(screen.getByText("00:02:05")).toBeInTheDocument();
    expect(screen.getByText("900")).toBeInTheDocument();
    expect(screen.getByText("20")).toBeInTheDocument();
    expect(screen.getByText("19(95%)")).toBeInTheDocument();
    expect(screen.getByText("110")).toBeInTheDocument();
    expect(screen.getByText("112")).toBeInTheDocument();

    // Second consecutive non-empty filter change
    setStatsRows([
      makeStats({
        words: 1500,
        restarted: 5,
        completed: 25,
        timeTyping: 3661,
        maxWpm: 155,
        avgWpm: 121,
        maxRaw: 162,
        avgRaw: 128,
        maxAcc: 100,
        avgAcc: 95,
        maxConsistency: 94,
        avgConsistency: 85,
      }),
    ]);
    setLast10Rows([
      makeStats({
        avgWpm: 124,
        avgRaw: 131,
        avgAcc: 96,
        avgConsistency: 87,
      }),
    ]);

    expect(screen.getByText("01:01:01")).toBeInTheDocument();
    expect(screen.getByText("1500")).toBeInTheDocument();
    expect(screen.getByText("30")).toBeInTheDocument();
    expect(screen.getByText("25(83%)")).toBeInTheDocument();
    expect(screen.getByText("121")).toBeInTheDocument();
    expect(screen.getByText("124")).toBeInTheDocument();
  });

  it("hides stats when results become empty and shows updated stats when restored", () => {
    render(() => <TestStats queryState={queryState} />);
    expect(screen.getByText("00:01:05")).toBeInTheDocument();

    setStatsRows([]);
    setLast10Rows([]);
    expect(screen.queryByText("time typing")).not.toBeInTheDocument();

    setStatsRows([makeStats({ words: 250, timeTyping: 42 })]);
    setLast10Rows([makeStats({ avgWpm: 88 })]);
    expect(screen.getByText("00:00:42")).toBeInTheDocument();
    expect(screen.getByText("250")).toBeInTheDocument();
    expect(screen.getByText("88")).toBeInTheDocument();
  });
});
