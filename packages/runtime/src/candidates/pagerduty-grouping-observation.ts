// Isolated connected candidate. The qualified offline registry never imports it.
import { z } from "zod";
import {
  pagerDutyGroupingFindingsSchema,
  type PagerDutyGroupingObservationContext,
} from "@hugr/pagerduty/grouping-observation-pilot";
import { defineObservationTool } from "../observation-tool.js";
import { LocalToolFailure } from "../registry.js";

export function createPagerDutyGroupingCandidate(context: PagerDutyGroupingObservationContext | null) {
  return defineObservationTool({
    id: "pagerduty/alert_grouping_diagnosis",
    name: "pd_service_grouping_observation",
    description: "Observe grouping strategy and time window for one host-bound PagerDuty service; preserve source gaps and mismatches. Read-only candidate, without a numeric score.",
    input: z.strictObject({}),
    findings: pagerDutyGroupingFindingsSchema,
    async run(_input, signal) {
      if (context === null) throw new LocalToolFailure("not_configured");
      const report = await context.session.inspect({ serviceName: context.scope.name }, signal);
      return { scope: context.scope, ...report };
    },
  });
}
