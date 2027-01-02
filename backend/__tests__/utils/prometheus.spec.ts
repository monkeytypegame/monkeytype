import { register } from "prom-client";
import { describe, expect, it } from "vitest";
import { recordClientErrorByVersion } from "../../src/utils/prometheus";

async function recordedVersions(): Promise<unknown[]> {
  const metric = await register
    .getSingleMetric("api_client_error_by_version")
    ?.get();
  return metric?.values.map((it) => it.labels["version"]) ?? [];
}

describe("recordClientErrorByVersion", () => {
  it("only keeps a limited number of real looking versions", async () => {
    recordClientErrorByVersion("2026.12.31_16.15_8b9194a39");
    recordClientErrorByVersion("DEVELOPMENT_CLIENT");
    recordClientErrorByVersion(undefined);
    recordClientErrorByVersion("made up");
    expect(await recordedVersions()).toEqual([
      "2026.12.31_16.15_8b9194a39",
      "DEVELOPMENT_CLIENT",
      "unknown",
      "invalid",
    ]);

    for (let i = 0; i < 1000; i++) {
      recordClientErrorByVersion(
        `2026.12.31_16.15_${i.toString(16).padStart(9, "0")}`,
      );
    }
    const versions = await recordedVersions();
    expect(versions).toContain("other");
    expect(versions.length).toBeLessThanOrEqual(503);
  });
});
