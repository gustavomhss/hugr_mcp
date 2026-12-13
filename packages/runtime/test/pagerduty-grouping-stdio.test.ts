import { expect, it } from "vitest";
import { runPagerDutyGroupingInstallSmoke } from "./pagerduty-grouping-install-smoke.mjs";

it("validates the isolated PagerDuty observation candidate through official-client subprocesses", async () => {
  const receipt = await runPagerDutyGroupingInstallSmoke();
  expect(receipt).toMatchObject({
    pagerDutyObservation: "PASS", productionDependenciesOnly: false,
    candidateTools: 1, offlineTools: 108, literalOracleCases: 11,
    boundaryCases: 2, configurationCases: 1, textModes: 2,
    fullResultModeParity: true, canonicalByteLimit: 20_000,
    cwdIndependent: true, loaderEnvironmentCleared: true,
  });
  console.info("HUGR_PAGERDUTY_OBSERVATION_STDIO " + JSON.stringify(receipt));
}, 120_000);
