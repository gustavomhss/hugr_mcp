// Explicit opt-in host for local exports. Not imported by the qualified CLI.
import { createHash } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import { z } from "zod";
import { defineObservationTool } from "../observation-tool.js";
import type { LocalTool } from "../registry.js";
import * as refunds from "@hugr/stripe/decision/ops_charge_refund_resolver";
import * as orders from "@hugr/stripe/decision/payment_failure_triage";
import * as migrations from "@hugr/supabase/decision/schema_deploy_gate";
import * as releases from "@hugr/sentry/decision/deploy_regression_report";
import * as canary from "@hugr/vercel/decision/canary_health_snapshot";
import * as recovery from "@hugr/pagerduty/decision/incident_health_snapshot";
import * as pressure from "@hugr/supabase/decision/connection_pool_diagnostics";
import * as alarm from "@hugr/aws-cloudwatch/decision/alarm_triage";

interface Diagnostic<Q extends z.ZodType, D extends z.ZodType, A extends z.ZodType> {
  description: string;
  input: Q;
  source: D;
  answer: A;
  analyze(query: z.output<Q>, data: z.output<D>): z.output<A>;
}

// Bind a validated copy once. Keep the full export with its owner instead of
// returning unrelated orders, incidents or deployments in every MCP response.
export function candidate<Q extends z.ZodType, D extends z.ZodType, A extends z.ZodType>(
  id: string, name: string, diagnostic: Diagnostic<Q, D, A>,
) {
  const { description, input, source, answer, analyze } = diagnostic;
  return {
    id, name,
    schema: () => z.toJSONSchema(source, { io: "input" }),
    bind(raw: unknown): LocalTool {
      const data = source.parse(raw);
      if (!isDeepStrictEqual(data, raw)) throw Error("lossy_source");
      const sourceSha256 = createHash("sha256").update(JSON.stringify(raw)).digest("hex");
      const findings = z.strictObject({
        query: input.nonoptional(), sourceSha256: z.string().regex(/^[a-f0-9]{64}$/), answer: answer.nonoptional(),
      }).refine(report => report.sourceSha256 === sourceSha256
        && isDeepStrictEqual(report.answer, analyze(report.query, data)));
      const tool = defineObservationTool({
        id, name, input, findings,
        description: "Local export only. " + description,
        async run(query) {
          return { query, sourceSha256, answer: analyze(query, data) };
        },
      });
      return {
        ...tool, descriptor: {
          ...tool.descriptor, annotations: { ...tool.descriptor.annotations, openWorldHint: false },
        },
      };
    },
  };
}

const candidates = [
  candidate("stripe/ops_charge_refund_resolver", "stripe_refund_reconciliation", refunds),
  candidate("stripe/payment_failure_triage", "stripe_order_recovery", orders),
  candidate("supabase/schema_deploy_gate", "supabase_migration_integrity", migrations),
  candidate("sentry/deploy_regression_report", "sentry_release_comparison", releases),
  candidate("vercel/canary_health_snapshot", "vercel_canary_comparison", canary),
  candidate("pagerduty/incident_health_snapshot", "pagerduty_recovery_stability", recovery),
  candidate("supabase/connection_pool_diagnostics", "supabase_pool_pressure", pressure),
  candidate("aws-cloudwatch/alarm_triage", "cloudwatch_alarm_explanation", alarm),
];

const config = z.strictObject({
  version: z.literal(1),
  sources: z.array(z.strictObject({ id: z.string(), data: z.unknown() })).min(1).max(candidates.length),
});

export function sourceSchemas() {
  return candidates.map(c => ({ id: c.id, name: c.name, data: c.schema() }));
}

export function bindDecisions(raw: unknown): ReadonlyMap<string, LocalTool> {
  const { sources } = config.parse(raw);
  const registry = new Map<string, LocalTool>();
  for (const { id, data } of sources) {
    const entry = candidates.find(c => c.id === id);
    if (!entry || registry.has(entry.name)) throw Error("invalid_source_selection");
    registry.set(entry.name, entry.bind(data));
  }
  return registry;
}
