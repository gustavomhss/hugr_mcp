import { expect, it } from "vitest";
import { qualifiedTools } from "../../../src/qualified.js";
import { targets as health } from "../health/targets.js";
import { checkComparison, checkLimitations } from "../operations/check-comparison.js";
import { build } from "../operations/runner.js";
import { targets as operations } from "../operations/targets.js";
import { ReadFailure, replay } from "../replay.js";
import { targets as review } from "../review/targets.js";
import { targets as scope } from "../scope/targets.js";
import { compareAcquisition, sourceTool } from "./comparison.js";
import { targets } from "./targets.js";

checkComparison(targets, [...operations, ...health, ...review, ...scope]);
checkLimitations(targets, new Map([
  ["stripe/balance_fund_flow_reconciliation", /test postings only/],
  ["vercel/build_cache_health", /cache unknown/],
  ["pagerduty/oncall_program_health_audit", /workload unknown/],
  ["sentry/issue_triage_and_forensics", /selected_events_only$/],
  ["supabase/incident_triage", /Synthetic counts only/],
  ["aws-cloudwatch/log_error_investigation", /returned events only|unknown/],
  ["cloudflare/sre_alert_investigation", /Delivery unknown/],
  ["aws-lambda/concurrency_capacity_planner", /Live usage unknown/],
]));

it.each(targets)("keeps source controls local and rejects invalid arguments for $id", async target => {
  const source = replay([]);
  const tool = sourceTool(target, source);
  expect(qualifiedTools.some(t => t.descriptor.name === tool.descriptor.name)).toBe(false);
  const concise = build(target, source, "concise");
  expect(Object.keys(tool.descriptor.inputSchema).sort()).toEqual(Object.keys(concise.descriptor.inputSchema).sort());
  expect(tool.descriptor.inputSchema.additionalProperties).toBe(false);
  const args = { path: "example", query: {}, extra: "private-fixture" };
  const result = await tool.invoke(args, new AbortController().signal);
  expect(result.isError).toBe(true);
  expect(JSON.stringify(result)).not.toContain("private-fixture");
  expect(source.verify()).toBe(0);
});

const size = (value: unknown) => Buffer.byteLength(JSON.stringify(value));

it.each([0, 1, 2, 3, 4, 5])("charges every source request, failure and discovery in set %i", async i => {
  const { peak, sessions, cases, discovery } = await compareAcquisition(i);
  expect([peak, sessions, cases.length]).toEqual([8, 2, 8]);
  for (const listings of Object.values(discovery)) {
    expect(listings).toHaveLength(2);
    for (const listing of listings) {
      expect(listing.requestBytes).toBe(size({ method: "tools/list", params: {} }));
      expect(listing.resultBytes).toBeGreaterThan(0);
    }
  }
  expect(discovery.composite).toEqual(discovery.concise);
  for (const [k, row] of cases.entries()) {
    const target = targets[k]!;
    const { args, reads } = target.fixture.cases[i]!;
    const name = sourceTool(target, replay([])).descriptor.name;
    expect(row.calls.direct).toEqual(reads.map(({ path, query = {}, result }) => {
      const params = { name, arguments: { path, query } };
      const failed = result instanceof ReadFailure;
      const text = failed ? JSON.stringify({ reason: result.reason }) :
        JSON.stringify(result, (_, value) => value === "private-fixture" ? undefined : value);
      return {
        argumentBytes: size(params.arguments),
        requestBytes: size({ method: "tools/call", params }),
        resultBytes: size({ ...(failed ? { isError: true } : {}), content: [{ type: "text", text }] }),
      };
    }));
    for (const mode of ["batch", "composite", "concise"] as const) {
      expect(row.calls[mode]).toHaveLength(1);
      expect(row.calls[mode][0]).toMatchObject({ argumentBytes: size(args), resultBytes: row.resultBytes[mode] });
    }
  }
});
