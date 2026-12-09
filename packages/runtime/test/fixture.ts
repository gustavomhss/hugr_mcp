// Synthetic local arithmetic only. This module is never imported by the CLI.
import { z } from "zod";
import { defineLocalTool, buildRegistry, type Catalog } from "../src/registry.js";

export const fixtureName = "fixture_sample_mean";
export const fixtureId = "fixture/sample_mean";
export const fixtureInput = z.strictObject({ samples: z.array(z.number().min(0).max(100)).min(1).max(10) });
export const fixtureFindings = z.strictObject({ samples: z.array(z.number()), mean: z.number() });

export function fixtureEnvelope(input: z.output<typeof fixtureInput>) {
  const mean = input.samples.reduce((a,b) => a+b,0) / input.samples.length;
  return {
    protocol: "hugr/1", tool: fixtureName, generated_at: "2026-01-01T00:00:00.000Z",
    scope: { dataset: "synthetic local fixture" },
    decision: { verdict: "computed", headline: "Synthetic sample mean", score: mean, score_semantics: "Arithmetic mean of 0–100 fixture samples", confidence: 1, counts: { samples: input.samples.length }, rationale: ["Arithmetic on supplied synthetic samples."] },
    onset: { detected: false, first_breach_at: null, last_breach_at: null, ongoing: false, duration_minutes: null, signal: null, source: null, method: "not applicable to a synthetic arithmetic fixture" },
    join: { keys: [], sources: [{ source: "fixture", status: "ok", records: input.samples.length }], edges: [], correlations: [] },
    memory: { key: "fixture", store: "disabled", previous_run_at: null, runs_seen: 0, trend: "unknown", deltas: {}, baseline: null, new_items: [], resolved_items: [], persisted: false },
    impact: { summary: "Synthetic computation only; no operational impact measured", affected_count: 0, affected_resources: [], blast_radius: {}, estimated_cost_usd: null, cost_model: null },
    next_actions: [], degraded: [], skill: { skill: "fixture", version: "1", path: "test/fixture.ts", rules: [], interpret: ["This is not provider evidence."] },
    findings: { samples: input.samples, mean },
  };
}
export const makeFixtureTool = (run: (input: z.output<typeof fixtureInput>, signal: AbortSignal) => Promise<unknown> = async input => fixtureEnvelope(input)) =>
  defineLocalTool({ id: fixtureId, name: fixtureName, description: "Compute the mean of synthetic numbers. Test fixture only.", input: fixtureInput, findings: fixtureFindings, openWorld: false, run });
export function fixtureCatalog(): Catalog {
  return {
    schemaVersion: 1,
    tools: [
      { id: fixtureId, status: "qualified", mcpName: fixtureName, contractVersion: "hugr/1", evidence: "evidence/synthetic-test.md" },
      { id: "fixture/unqualified", status: "imported_unverified" },
    ],
    designs: [{ id: "future_fixture", status: "designed" }], unresolvedRefactorNames: [],
  };
}
export const fixtureRegistry = (tool = makeFixtureTool()) => buildRegistry(fixtureCatalog(), [tool]);
