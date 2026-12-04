import type { RawLogV1_1 } from "@monkeytype/analysis";

import { fireEvent, render, screen, waitFor } from "@solidjs/testing-library";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  resetGoalsStoreForTesting,
  setActiveGoalId,
} from "../../../src/ts/analysis/goals";
import { analysisStorage } from "../../../src/ts/analysis/storage";
import { generateUlid } from "../../../src/ts/analysis/ulid";
import { AnalysisPage } from "../../../src/ts/components/pages/analysis/AnalysisPage";
import * as JSONData from "../../../src/ts/utils/json-data";

function makeLogWithError(): RawLogV1_1 {
  return {
    v: "1.1",
    logId: generateUlid(1795900000000),
    aborted: false,
    startedAt: 1795900000000,
    appVersion: "26.43.0",
    clock: "event.timeStamp",
    previewMs: 250.4,
    platform: "mac",
    settings: {
      stopOnError: "off",
      blindMode: false,
      lazyMode: false,
      emulatedLayout: null,
      source: "free",
    },
    goal: {
      mode: "words",
      mode2: 10,
      language: "english",
      layout: "qwerty",
      kind: "peak",
    },
    target: "the end now",
    events: [
      { t: 0, d: 55, code: "KeyT", key: "t" },
      // Transpose "he" -> "eh"
      { t: 55, d: 50, code: "KeyE", key: "e" },
      { t: 85, d: 52, code: "KeyH", key: "h" },
      { t: 145, d: 48, code: "Space", key: " " },
      { t: 210, d: 50, code: "KeyE", key: "e" },
      { t: 265, d: 54, code: "KeyN", key: "n" },
      { t: 325, d: 58, code: "KeyD", key: "d" },
    ],
  };
}

describe("AnalysisPage", () => {
  beforeEach(async () => {
    vi.spyOn(JSONData, "getLanguage").mockResolvedValue({
      name: "english",
      words: ["the", "end", "now", "later"],
    });
    resetGoalsStoreForTesting();
    await analysisStorage.clearAll();
  });

  afterEach(async () => {
    await analysisStorage.clearAll();
    resetGoalsStoreForTesting();
    vi.restoreAllMocks();
  });

  it("renders overall diagnostics, bottlenecks, and clickable raw trace inspector", async () => {
    const log = makeLogWithError();
    await analysisStorage.saveLog(log);

    render(() => <AnalysisPage />);
    // Switch to All logs so the untagged sample log is shown
    setActiveGoalId(null);

    await waitFor(() => {
      expect(screen.getByText("Overall Diagnostics")).toBeInTheDocument();
      expect(screen.getByText("Top Bottlenecks")).toBeInTheDocument();
      expect(
        screen.getByText("Raw Keystroke Trace Inspector"),
      ).toBeInTheDocument();
      expect(screen.getByText("the end now")).toBeInTheDocument();
    });

    // Click the log row to open the raw keystroke trace inspector
    fireEvent.click(screen.getByText("the end now"));

    await waitFor(() => {
      expect(screen.getByText(log.logId)).toBeInTheDocument();
      expect(screen.getByText("Raw JSON")).toBeInTheDocument();
    });

    // Toggle raw JSON view
    fireEvent.click(screen.getByText("Raw JSON"));
    await waitFor(() => {
      expect(screen.getByText("RawLogV1_1 JSON")).toBeInTheDocument();
    });
  });
});
