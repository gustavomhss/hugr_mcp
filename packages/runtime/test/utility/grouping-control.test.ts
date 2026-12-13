import { it, expect } from "vitest";
import { groupingCases } from "./grouping.js";
import { controls, controlSource, conventionalGrouping, measure } from "./grouping-control.js";

it.each(groupingCases)("conventional grouping / %s", async (scenario, _legacy, required) => {
  const source = controlSource(scenario);
  const result = await measure(controls(source), conventionalGrouping);
  expect(result.answer).toBe(required);
  const reads = source.verify();
  expect(result.calls).toEqual(["find_service", "list_settings", "setting_detail"].slice(0, reads));
  expect(reads).toBe(scenario === "empty" || scenario === "timeout" ? 2 : 3);
  console.log("HUGR_GROUPING_CONTROL", JSON.stringify({ scenario, reads, ...result }));
});
