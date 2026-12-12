import type { ChartData } from "@monkeytype/schemas/results";

import { render, screen } from "@solidjs/testing-library";
import { createEffect, createSignal, JSXElement, ParentProps } from "solid-js";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { useQueryMock, isModalOpenMock } = vi.hoisted(() => ({
  useQueryMock: vi.fn(),
  isModalOpenMock: vi.fn(),
}));

vi.mock("@tanstack/solid-query", async (importOriginal) => ({
  ...(await importOriginal()),
  useQuery: useQueryMock,
}));

vi.mock("../../../../src/ts/collections/results", () => ({
  getSingleResultQueryOptions: vi.fn((id: string) => ({
    queryKey: ["results", id],
    queryFn: vi.fn(),
  })),
}));

vi.mock("../../../../src/ts/states/modals", () => ({
  isModalOpen: isModalOpenMock,
}));

vi.mock("../../../../src/ts/components/common/AnimatedModal", () => ({
  AnimatedModal: (props: ParentProps): JSXElement => (
    <div>{props.children}</div>
  ),
}));

vi.mock("../../../../src/ts/components/common/ChartJs", () => ({
  ChartJs: (props: {
    data: { labels: string[]; datasets: { data: number[] }[] };
  }): JSXElement => {
    const [summary, setSummary] = createSignal("");
    createEffect(() => {
      const labels = props.data.labels.join(",");
      const wpm = props.data.datasets[0]?.data.join(",") ?? "";
      setSummary(`${labels}|${wpm}`);
    });
    return <div data-testid="chart-summary">{summary()}</div>;
  },
}));

import { MiniResultChart } from "../../../../src/ts/components/pages/account/MiniResultChart";

function makeChartData(
  wpm: number[],
  burst: number[],
  err: number[],
): ChartData {
  return { wpm, burst, err };
}

describe("MiniResultChart", () => {
  let setResultData: (val: { chartData: ChartData } | undefined) => void;

  beforeEach(() => {
    isModalOpenMock.mockReset().mockReturnValue(true);

    const [resultData, _setResultData] = createSignal<
      { chartData: ChartData } | undefined
    >({
      chartData: makeChartData([80, 90], [85, 95], [0, 1]),
    });
    setResultData = _setResultData;

    useQueryMock.mockReset().mockImplementation(() => ({
      get data() {
        return resultData();
      },
      isLoading: false,
      isError: false,
      error: null,
    }));
  });

  it("renders initial chart data for selected result", () => {
    const [resultId] = createSignal("result-1");
    render(() => <MiniResultChart resultId={resultId()} />);

    expect(screen.getByTestId("chart-summary")).toHaveTextContent("1,2|80,90");
  });

  it("updates chart data when switching to another result without unmounting", () => {
    const [resultId, setResultId] = createSignal("result-1");
    render(() => <MiniResultChart resultId={resultId()} />);
    expect(screen.getByTestId("chart-summary")).toHaveTextContent("1,2|80,90");

    setResultId("result-2");
    setResultData({
      chartData: makeChartData([110, 120, 130], [115, 125, 135], [0, 0, 2]),
    });

    expect(screen.getByTestId("chart-summary")).toHaveTextContent(
      "1,2,3|110,120,130",
    );
  });
});
