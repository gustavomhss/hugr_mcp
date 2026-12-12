import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { z } from "zod";
import { catalogSchema } from "../../../src/registry.js";
import { checkSources } from "../acquisition/check-sources.js";
import { targets as acquisition } from "../acquisition/targets.js";
import { targets as health } from "../health/targets.js";
import { checkComparison, checkLimitations } from "../operations/check-comparison.js";
import { targets as operations } from "../operations/targets.js";
import { targets as review } from "../review/targets.js";
import { targets as scope } from "../scope/targets.js";
import { limitations, targets } from "./targets.js";

const earlier = [...operations, ...health, ...review, ...scope, ...acquisition];
checkComparison(targets, earlier, 29);
checkLimitations(targets, limitations);
checkSources(targets, 29);

const text = z.string().trim().min(1);
const entry = z.strictObject({
  id: text, source: z.enum(["simulated", "local", "documentary"]),
  question: text, scope: text, gap: text, decision: text, evidence: text,
});

it("accounts for every offline ID once, including the seven earlier individual pilots", () => {
  const root = new URL("../../../../../", import.meta.url);
  const read = (name: string) => JSON.parse(readFileSync(new URL(name, root), "utf8"));
  const catalog = catalogSchema.parse(read("catalog/inventory.json"));
  const qualified = catalog.tools.filter(t => t.status === "qualified" && t.qualificationScope === "offline_snapshot");
  const individual = [
    "aws-rds/db_cost_optimizer", "pagerduty/alert_grouping_diagnosis", "vercel/check_gated_promotion",
    "sentry/release_regression_analysis", "stripe/transaction_dispute_evidence_chain",
    "pagerduty/deployment_rca", "sentry/deploy_regression_report",
  ];
  const assignments = Array.from({ length: 8 }, (_, i) => {
    const lane = z.array(entry).parse(read("evidence/agent-utility/completion/lane-" + (i + 1) + ".json"));
    expect(lane).toHaveLength(i < 5 ? 8 : 7);
    expect(lane.filter(t => t.source === "documentary")).toHaveLength(4);
    return lane;
  }).flat();
  const ids = [...individual, ...earlier.map(t => t.id), ...assignments.map(t => t.id)];
  expect(new Set(ids).size).toBe(108);
  expect(ids.sort()).toEqual(qualified.map(t => t.id).sort());
  const executable = assignments.filter(t => t.source !== "documentary");
  expect(executable.map(t => t.id).sort()).toEqual(targets.map(t => t.id).sort());
  for (const t of assignments) {
    expect(t.evidence).toBe(qualified.find(q => q.id === t.id)?.evidence);
    expect(readFileSync(new URL(t.evidence, root), "utf8").trim()).not.toBe("");
  }
});

it.each(targets)("keeps the limitation check explicit and scripts lossless for $id", target => {
  const limit = limitations.get(target.id)!;
  expect(limit.global || limit.sticky || limit.test("")).toBe(false);
  expect(target.description.trim().length).toBeGreaterThan(0);
  for (const { args, reads } of target.fixture.cases) {
    expect(JSON.parse(JSON.stringify(args))).toStrictEqual(args);
    for (const step of reads) {
      if (step.result instanceof Error) continue;
      expect(JSON.parse(JSON.stringify(step.result))).toStrictEqual(step.result);
    }
  }
});
