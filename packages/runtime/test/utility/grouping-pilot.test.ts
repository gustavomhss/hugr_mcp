import { ToolSchema } from "@modelcontextprotocol/sdk/types.js";
import { it, expect } from "vitest";
import { z } from "zod";
import { GroupingRequest, inspectGrouping } from "@hugr/pagerduty/grouping-read-pilot";
import { errorResult, type LocalTool } from "../../src/registry.js";
import { qualifiedTools } from "../../src/qualified.js";
import { groupingCases } from "./grouping.js";
import { controls, controlSource, conventionalGrouping, measure } from "./grouping-control.js";

// Isolated experiment, deliberately no production descriptor or registration.
const name = "fixture_inspect_grouping";
it.each(groupingCases)("paired grouping / %s", async (scenario, _legacy, required) => {
  const reference = controlSource(scenario);
  const control = await measure(controls(reference), conventionalGrouping);
  const source = controlSource(scenario);
  const composite: LocalTool = {
    id: "fixture/inspect_grouping",
    descriptor: ToolSchema.parse({
      name, description: "Inspect grouping for one named service",
      inputSchema: z.toJSONSchema(z.strictObject({ serviceName: z.string().min(1).max(256) })),
    }),
    async invoke(raw, signal) {
      if (!GroupingRequest.safeParse(raw).success) return errorResult("invalid_arguments");
      const result = await inspectGrouping(source, raw, signal);
      return { content: [{ type: "text", text: JSON.stringify(result) }] };
    },
  };
  expect(qualifiedTools.some(t => t.descriptor.name === name)).toBe(false);
  const candidate = await measure([composite], async call => {
    const result = await call(name, { serviceName: "Checkout" });
    expect(result).toMatchObject({ serviceId: "s1" });
    if (scenario === "detail_failure") expect(result).toMatchObject({ settingId: "t1", reason: "unavailable" });
    if (scenario === "timeout") expect(result).toMatchObject({ reason: "timeout" });
    const observation = z.object({ state: z.string(), strategy: z.string().optional(),
      windowSeconds: z.number().optional() }).parse(result);
    return observation.state === "configured"
      ? observation.strategy + ":" + observation.windowSeconds : observation.state;
  });
  expect(candidate.answer).toBe(required);
  expect(control.answer).toBe(required);
  expect(candidate.calls).toEqual([name]);
  const logicalReads = reference.verify();
  expect(source.verify()).toBe(logicalReads);
  console.info("HUGR_GROUPING_PAIRED", JSON.stringify({ scenario, logicalReads, control, candidate }));
});
