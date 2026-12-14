// Studio and CLI composition over reviewed, host-selected projections. A recipe
// never supplies an adapter, file, description, endpoint or executable expression.
import {
  paymentCatalog,
  paymentHost,
  paymentSource,
} from "./recipe-payments.mjs";
import { focusCatalog, focusHost, focusSource } from "./recipe-focus.mjs";
import {
  coincidenceSchema,
  coincidenceCatalog,
  planCheckout,
  checkoutSnapshot,
} from "./recipe-checkout.mjs";
import { z } from "zod";
import { resolve } from "node:path";
import { loadBytes } from "./files.mjs";
import { bindTask, collectTask } from "./tasks/bind.mjs";
import { defineObservationTool } from "../src/observation-tool.ts";
import { collectors, config, answer } from "./candidates/01-data/index.mjs";
import {
  declaration,
  parseUniqueJSON,
} from "./candidates/01-data/adapters.mjs";
import { digest, MAX_BYTES } from "./candidates/01-data/cohort.mjs";
import { need, projectCatalog } from "./candidates/01-data/composer.mjs";

import {
  liveSchema,
  liveCosts,
  prepareSources,
  workProviders,
} from "./recipe-sources.mjs";
import { prepareQuery, decide } from "./recipe-policy.mjs";

const role = z.string().regex(/^[a-z][a-z0-9_]{0,31}$/);
const capability = z
  .string()
  .max(96)
  .regex(/^[a-z][a-z0-9_.]*\.v[1-9][0-9]*$/);
const step = z.strictObject({
  op: z.enum(["compare", "reconcile"]),
  left: role,
  right: role,
  as: role,
});
const comparisonSchema = z.strictObject({
  version: z.literal(1),
  id: role,
  inputs: z.record(role, capability),
  steps: z.array(step).min(1).max(8),
  output: role,
});
export const recipeSchema = z.union([comparisonSchema, coincidenceSchema]);
const format = z.enum(["csv", "json"]);
const hostSchema = z.strictObject({
  version: z.literal(1),
  synthetic: z.boolean(),
  scope: z.string(),
  cohorts: z.array(z.string()).min(1).max(16),
  before: config.shape.before,
  after: config.shape.after,
  sources: z.partialRecord(
    format,
    z.strictObject({
      file: z.string().min(1).max(4096),
      coverage: z.enum(["complete", "partial"]),
    }),
  ),
  bindings: z.record(role, z.tuple([format, z.enum(["before", "after"])])),
});
const onlineHostSchema = liveSchema(hostSchema, role);
const semantic = {
  capability: "work.completed.v1",
  unit: "count",
  grain: "cohort_record",
  timeBasis: "completed_at_utc",
  aggregation: "sum_disjoint_records",
  currency: null,
};
const sourceId = (provider) => "01-data/" + provider + "_cohort";

export const catalog = [...format.options, ...workProviders.options]
  .map((provider) => ({
    provider,
    id: sourceId(provider),
    name: collectors[sourceId(provider)].name,
    ...semantic,
  }))
  .concat(paymentCatalog, focusCatalog, coincidenceCatalog);

export async function readDocument(file) {
  const bytes = await loadBytes(file, 32768);
  return parseUniqueJSON(
    new TextDecoder("utf-8", { fatal: true }).decode(bytes),
  );
}

export function planRecipe(
  raw,
  selection,
  now = Math.floor(Date.now() / 1000),
) {
  if (raw?.version === 2) return planCheckout(raw, selection, now);
  const online = selection?.asOf === "now";
  const r = comparisonSchema.safeParse(raw),
    h = (
      online ? onlineHostSchema : z.union([hostSchema, paymentHost, focusHost])
    ).safeParse(selection);
  need(r.success, "invalid_recipe");
  need(h.success, "invalid_host");
  const recipe = r.data,
    host = h.data;
  if (online) host.asOf = now;
  const { scope, before, after, cohorts } = host;
  const sources = new Map();
  for (const [provider, source] of Object.entries(host.sources)) {
    if (host.profile === "focus") {
      need(
        recipe.steps.length === 1 && recipe.steps[0].op === "compare",
        "invalid_step",
      );
      sources.set(provider, focusSource(provider, host, now));
      continue;
    }
    if (host.profile === "payments") {
      sources.set(provider, paymentSource(provider, host, now));
      continue;
    }
    const id = sourceId(provider),
      entry = collectors[id];
    const options = config.parse({
      source: provider,
      semantic: { ...semantic, scope },
      before,
      after,
      cohorts,
      coverage: source.coverage,
    });
    const io = { now, source: { provider, selection: options } };
    sources.set(provider, {
      id,
      entry,
      options,
      decl: declaration(provider, options, io),
      input: (bytes) => ({ ...io, source: { ...io.source, bytes } }),
      project(a) {
        const valid = a.comparison.status === "comparable";
        return {
          observations: a.observations,
          analysis: {
            tool: id,
            beforeRate: valid ? a.before.rate : null,
            afterRate: valid ? a.after.rate : null,
            fixedMixAfterRate: a.comparison.fixedMixAfterRate,
            gaps: a.gaps,
          },
        };
      },
    });
  }
  const bindings = Object.create(null),
    windows = Object.create(null);
  const used = new Set();
  for (const [key, [provider, period]] of Object.entries(host.bindings)) {
    need(sources.has(provider), "missing_source");
    bindings[key] = sources.get(provider).id;
    windows[key] = period === "all" ? [before[0], after[1]] : host[period];
    used.add(provider);
  }
  need(used.size === sources.size, "unused_source");
  const limits = online ? liveCosts(host, sources) : undefined;
  const declarations = [...sources.values()].map((s) => s.decl);
  const entries = declarations.map(({ name, ...entry }) => entry);
  const { compiled, main } = prepareQuery(
    recipe,
    bindings,
    entries,
    windows,
    limits,
  );
  const summary = {
    id: recipe.id,
    recipeSha256: digest(recipe),
    populationSha256: compiled.selected[main.left].population,
    synthetic: host.synthetic,
    bindings: { ...bindings },
    windows: { ...windows },
    scope,
    cohorts: cohorts ?? [],
    reads: sources.size,
    ...(online ? { collection: "api", asOf: now } : {}),
    budgetUpperBound: online
      ? {
          ...compiled.spent,
          millis: Math.min(60000, compiled.spent.millis),
          chargeMinor: null,
        }
      : compiled.spent,
  };
  return {
    recipe,
    host,
    bindings,
    sources,
    declarations,
    summary,
    online,
    limits,
  };
}

const status = z.enum(["equal", "different", "inconclusive"]);
const resultSchema = z.strictObject({
  collection: z
    .strictObject({ mode: z.literal("api"), asOf: z.int() })
    .optional(),
  populationSha256: z.string().regex(/^[a-f0-9]{64}$/),
  recipeSha256: z.string().regex(/^[a-f0-9]{64}$/),
  synthetic: z.boolean(),
  scope: z.string(),
  cohorts: z.array(z.string()),
  output: role,
  status: z.enum(["equal", "different", "inconclusive", "conflict"]),
  delta: z.int().nullable(),
  unit: z.enum(["count", "minor"]),
  currency: z.literal("BRL").nullable(),
  capability,
  steps: z.array(step.extend({ status, delta: z.int().nullable() })),
  inputs: z.array(
    z.strictObject({
      role,
      tool: z.string(),
      ...answer.shape.observations.shape.before.shape,
    }),
  ),
  analysis: z.array(
    z.union([
      z.strictObject({ tool: z.string(), asOf: z.int(), decision: z.string() }),
      z.strictObject({
        tool: z.string(),
        beforeRate: z.number().nullable(),
        afterRate: z.number().nullable(),
        fixedMixAfterRate: z.number().nullable(),
        gaps: answer.shape.gaps,
      }),
    ]),
  ),
});

// Keep the existing count and order contracts intact. FOCUS costs can be signed.
const costResult = resultSchema.extend({
  unit: z.literal("microcurrency"),
  currency: z.string().regex(/^[A-Z]{3}$/),
  inputs: z.array(
    resultSchema.shape.inputs.element.extend({ value: z.int().nullable() }),
  ),
  analysis: z.array(
    z.strictObject({
      tool: z.string(),
      basis: z.literal("BilledCost"),
      category: z.literal("Usage"),
      equivalence: z.literal("host_attested"),
    }),
  ),
});

export async function snapshot(raw, selection, directory, deps, now) {
  const plan = planRecipe(raw, selection, now);
  need(plan.online === (deps !== undefined), "collection_mode_mismatch");
  if (raw.version === 2) return checkoutSnapshot(plan, directory, deps);
  const {
    recipe,
    host,
    bindings,
    sources,
    declarations,
    summary,
    online,
    limits,
  } = plan;
  const read = online ? prepareSources(host, sources, deps) : undefined;
  const tools = [],
    reports = new Map(),
    analysis = [];
  for (const [provider, { id, entry, options, input, project }] of sources) {
    const io = read
      ? await read(provider)
      : input(
          await loadBytes(
            resolve(directory, host.sources[provider].file),
            MAX_BYTES,
          ),
        );
    const data = await collectTask(
      {
        id,
        entry,
        kind: online ? entry.kind : "local",
        options,
        connection: {},
      },
      io,
    );
    const tool = bindTask(id, entry, data);
    tools.push(tool.descriptor);
    const response = await tool.invoke({}, new AbortController().signal);
    need(!response.isError, "source_failed");
    const a = response.structuredContent.findings.answer;
    const report = project(a);
    reports.set(provider, report.observations);
    analysis.push(report.analysis);
  }
  const projected = projectCatalog(tools, declarations);
  const observations = Object.fromEntries(
    Object.entries(host.bindings).map(([key, [provider, period]]) => [
      key,
      reports.get(provider)[period],
    ]),
  );
  const decision = decide(recipe, bindings, projected, observations, limits);
  const schema = host.profile === "focus" ? costResult : resultSchema;
  const findings = schema.parse({
    ...(online ? { collection: { mode: "api", asOf: host.asOf } } : {}),
    synthetic: host.synthetic,
    recipeSha256: summary.recipeSha256,
    populationSha256: summary.populationSha256,
    scope: host.scope,
    cohorts: summary.cohorts,
    output: recipe.output,
    ...decision,
    inputs: Object.entries(observations).map(([role, o]) => ({
      role,
      tool: bindings[role],
      ...o,
    })),
    analysis,
  });
  return bindComparison(recipe, findings);
}

export function bindComparison(recipe, findings) {
  const schema = findings.unit === "microcurrency" ? costResult : resultSchema;
  return defineObservationTool({
    id: "recipes/" + recipe.id,
    name: "sq_" + recipe.id,
    input: z.strictObject({}),
    findings: schema,
    description:
      (findings.synthetic ? "Synthetic example. " : "") +
      (findings.unit === "microcurrency"
        ? "Compare selected Usage BilledCost in millionths of the billing currency. Host-attested resource mapping. No causal savings or total invoice inference."
        : findings.unit === "minor"
          ? "Check the face value of selected fully paid one-time BRL orders by creation time. No settlement or revenue inference."
          : "Compare completed work counts. Conflicts or evidence gaps block the conclusion. Rates are per source. No causal inference."),
    run: async () => findings,
  });
}
