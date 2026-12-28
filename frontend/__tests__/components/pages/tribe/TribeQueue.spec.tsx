import { render } from "@solidjs/testing-library";
import { beforeEach, describe, expect, it } from "vitest";

import {
  formatQueueEta,
  TribeQueue,
} from "../../../../src/ts/components/pages/tribe/TribeQueue";
import { setQueue } from "../../../../src/ts/states/tribe";

describe("formatQueueEta", () => {
  it("says it is estimating without an estimate", () => {
    expect(formatQueueEta(undefined)).toBe("estimating wait time");
  });

  it("rounds to minutes", () => {
    expect(formatQueueEta(0)).toBe("less than a minute");
    expect(formatQueueEta(59)).toBe("less than a minute");
    expect(formatQueueEta(60)).toBe("about 1 minute");
    expect(formatQueueEta(150)).toBe("about 3 minutes");
  });
});

describe("TribeQueue", () => {
  beforeEach(() => setQueue(undefined));

  it("shows the place in line and the estimate, and follows updates", () => {
    setQueue({ admitted: false, position: 3, size: 12 });
    const { container } = render(() => <TribeQueue />);
    expect(container.textContent).toContain("position 3 of 12");
    expect(container.textContent).toContain("estimating wait time");

    setQueue({ admitted: false, position: 1, size: 10, etaSeconds: 30 });
    expect(container.textContent).toContain("position 1 of 10");
    expect(container.textContent).toContain("less than a minute");
  });
});
