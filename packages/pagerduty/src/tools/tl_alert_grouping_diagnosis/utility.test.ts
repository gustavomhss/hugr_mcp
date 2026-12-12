import { expect, it } from "vitest";
import { groupingCases, groupingReads } from "../../../../runtime/test/utility/grouping.js";
import { record, replay } from "../../../../runtime/test/utility/replay.js";
import { alertGroupingDiagnosisHandler } from "./handler.js";

it.each(groupingCases)("legacy grouping / %s", async (scenario, legacy, required) => {
  const source = replay(groupingReads(scenario));
  const ctx = { provider: source } as unknown as Parameters<typeof alertGroupingDiagnosisHandler>[1];
  const { content } = await alertGroupingDiagnosisHandler({ service_name: "Checkout" }, ctx);
  expect(content).toContain("Service ID: s1");
  const observed = content.includes("No alert grouping setting is configured") ? "absent"
    : content.includes("Type: time") && content.includes("Time Window: 300s") ? "time:300" : "unknown";
  record("grouping/" + scenario, observed, legacy, required, source.verify());
});
