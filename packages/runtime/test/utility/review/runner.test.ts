import { expect, it } from "vitest";
import { targets as health } from "../health/targets.js";
import { checkComparison } from "../operations/check-comparison.js";
import { build } from "../operations/runner.js";
import { targets as operations } from "../operations/targets.js";
import { ReadFailure, replay } from "../replay.js";
import { targets } from "./targets.js";

checkComparison(targets, [...operations, ...health]);

// Check the text on its own. A short answer must not lose the qualification
// that distinguishes an observed subset from a total or an unknown from zero.
const limitations = new Map<string, RegExp>([
  ["stripe/account_capability_inspector", /snapshot only|unavailable:/],
  ["vercel/artifact_storage_audit", /SAMPLE ONLY|UNKNOWN\//],
  ["pagerduty/escalation_resolver", /handoffs unverified|coverage unknown/],
  ["sentry/alert_noise_audit", /config_only/],
  ["supabase/connection_pool_diagnostics", /client count unknown|utilization unknown/],
  ["aws-cloudwatch/filter_log_events", /returned logs only|total unknown|matches unknown/],
  ["cloudflare/incident_triage", /downtime unknown|timing unavailable/],
  ["aws-ec2/elastic_ip_inventory", /Spare capacity unknown/],
]);

it.each(targets)("retains scope and explicit timeout in concise text for $id", async target => {
  const limitation = limitations.get(target.id);
  if (!limitation) throw Error("Missing scope qualification");
  let timeout = false;
  for (const scenario of target.fixture.cases) {
    const source = replay(scenario.reads);
    const tool = build(target, source, "concise");
    const result = await tool.invoke(scenario.args, new AbortController().signal);
    expect(source.verify()).toBe(scenario.reads.length);
    const [item] = result.content;
    if (result.isError || item?.type !== "text") throw Error(scenario.name);
    const { answer } = JSON.parse(item.text);
    expect(answer).toMatch(limitation);
    if (scenario.reads.some(r => r.result instanceof ReadFailure && r.result.reason === "timeout")) {
      expect(answer).toContain("timeout");
      timeout = true;
    }
  }
  expect(timeout).toBe(true);
});
