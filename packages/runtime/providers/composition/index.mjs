import { createHash } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import { z } from "zod";
import { canonical } from "../history.mjs";
import { defineObservationTool } from "../../src/observation-tool.ts";
import { compositionCatalog } from "./catalog.mjs";
import { deepCatalog } from "./deep.mjs";
import { expandedCatalog } from "./expanded.mjs";
import { verifyBinding } from "./review.mjs";
import { setSchemas, evaluateSet, validSets } from "./sets.mjs";
import {
  hypothesisSchemas, validHypotheses, evaluateHypotheses, conditionHolds, orderPlan,
} from "./hypotheses.mjs";
import { diagnosticContracts } from "./contracts.mjs";
import {
  graphSchemas, read, compare, observed, evaluateAlignment, evaluateAggregate,
} from "./v2.mjs";

export { compositionCatalog };
export const allCompositions = () => [...compositionCatalog(), ...deepCatalog(), ...expandedCatalog()];
const entries = allCompositions();
const id = z.string().regex(/^[a-z][a-z0-9_-]*\/[a-z][a-z0-9_]*$/).max(100);
const name = z.string().regex(/^[a-z][a-z0-9_]*$/).max(80);
const scalar = z.union([z.string().max(160), z.boolean(), z.number()]);
const path = z.string().max(96).regex(/^[a-zA-Z][a-zA-Z0-9_]*(\.[a-zA-Z][a-zA-Z0-9_]*){0,4}$/);
const field = z.union([path, z.string().max(96).regex(/^[a-zA-Z][a-zA-Z0-9_]*\[\]\.[a-zA-Z][a-zA-Z0-9_]*$/)]);
const check = z.strictObject({
  field, op: z.enum(["eq", "gt", "lt", "count_gt"]), value: scalar.optional(),
  than: path.optional(), guard: z.boolean().optional(),
});
const step = z.strictObject({
  id,
  args: z.record(z.string().regex(/^[a-zA-Z][a-zA-Z0-9_]{0,63}$/), z.union([scalar, z.array(scalar).max(64)])).optional(),
  checks: z.array(check).min(1).max(4),
});
const legacyPlan = z.strictObject({
  version: z.literal(1), match: z.enum(["all", "any"]),
  steps: z.array(step).min(2).max(4),
  align: z.array(path).max(4).optional(),
});
const { graph, aggregate, alignment } = graphSchemas({ id, path, scalar, step, check });
const judgment = z.enum(["observed", "not_observed", "inconclusive"]);
const alias = z.string().regex(/^[a-z][a-z0-9_]{0,31}$/);
const { sets, results } = setSchemas({ id, path, alias, aggregate, judgment });
const { when, hypotheses, rankings } = hypothesisSchemas({ id, alias, judgment });
const advanced = graph.extend({
  steps: z.array(graph.shape.steps.element.extend({ when })).min(2).max(6),
  sets, hypotheses, linked: z.literal(true).optional(),
});
const plan = z.discriminatedUnion("version", [legacyPlan, advanced]);
const request = z.strictObject({ template: name.optional(), plan: plan.optional() });
export { request as compositionRequest };
const sha = z.string().regex(/^[a-f0-9]{64}$/);
const digest = (value) => createHash("sha256").update(JSON.stringify(canonical(value))).digest("hex");
const failure = z.enum(["choose_template_or_plan", "unknown_template", "source_not_selected", "invalid_arguments",
  "duplicate_source", "invalid_check", "invalid_alignment", "missing_predicate", "invalid_field",
  "invalid_dependency", "ambiguous_rows", "invalid_set", "invalid_hypothesis"]);
const validation = z.strictObject({
  valid: z.boolean(), reason: failure.nullable(), step: z.int().nonnegative().nullable(),
  sources: z.array(id).max(6), planSha256: sha.nullable(),
});
const catalog = z.strictObject({
  selected: z.array(z.strictObject({ id, tool: name })).max(38),
  available: z.array(z.strictObject({ template: name, question: z.string(), scope: z.string() })).max(entries.length),
  example: plan.optional(), guide: z.string(),
});
const measured = {
  outcome: judgment, actual: scalar.nullable(), target: scalar.nullable(),
  matches: z.int().nonnegative().optional(),
  unknown: z.int().nonnegative().optional(), firstMatchRow: z.int().nonnegative().optional(),
};
const result = z.strictObject({
  outcome: judgment, planSha256: sha, question: z.string(), scope: z.string(), match: z.enum(["all", "any"]),
  aligned: z.array(z.union([
    z.strictObject({ field: path, matched: z.boolean() }), alignment.extend({ matched: z.boolean() }),
  ])).max(4),
  evidence: z.array(z.strictObject({
    id, sourceSha256: sha, resultSha256: sha, startedAt: z.int().nonnegative(),
    checks: z.array(z.union([
      check.extend({ ...measured, rows: z.int().nonnegative().optional() }),
      aggregate.extend({ ...measured, rowCount: z.int().nonnegative() }),
    ])).max(4),
  })).max(6),
  blocked: z.array(z.strictObject({ id, by: z.array(id).min(1).max(5) })).max(5).optional(),
  linked: z.boolean().optional(), sets: results, hypotheses: rankings,
  limits: z.string(),
});
export { result as compositionFindings };

// Read only named properties from the published answer contract. A union
// branch without the field can never supply a positive or negative match.
const branches = (schema) => schema?.anyOf ?? schema?.oneOf ?? (schema ? [schema] : []);
function schemaAt(answer, field) {
  let variants = branches(answer);
  for (const key of field.split(".")) {
    const list = key.endsWith("[]"), property = list ? key.slice(0, -2) : key;
    variants = variants.flatMap((schema) =>
      schema.properties && Object.hasOwn(schema.properties, property) ? branches(schema.properties[property]) : []);
    if (list) variants = variants.flatMap((schema) => branches(schema.items));
  }
  return variants.filter((schema) => schema.type !== "null");
}
const type = (schema) => schema.type === "integer" ? "number" : schema.type;
function accepts(answer, { field, op, value, than }) {
  const schemas = schemaAt(answer, field);
  if (!schemas.length || (value === undefined) === (than === undefined)) return false;
  if (op === "count_gt") return schemas.every((s) => type(s) === "array") && Number.isSafeInteger(value) && value >= 0;
  if (op === "eq") return than === undefined && schemas.some((s) => type(s) === typeof value &&
    (!s.enum || s.enum.includes(value)) && (!Object.hasOwn(s, "const") || s.const === value));
  if (!schemas.every((s) => type(s) === "number")) return false;
  if (!than) return typeof value === "number";
  // Compare the same metric in different groups (for example baseline vs
  // recent), never combine currencies, counts or arbitrary paths arithmetically.
  const targets = schemaAt(answer, than);
  return than !== field && field.split(".").at(-1) === than.split(".").at(-1) &&
    targets.length > 0 && targets.every((s) => type(s) === "number");
}
function rowSchema(answer, rows) {
  const arrays = schemaAt(answer, rows);
  if (!arrays.length || !arrays.every(s => type(s) === "array" && s.items)) return null;
  return { anyOf: arrays.flatMap(s => branches(s.items)) };
}

function acceptsAggregate(answer, rule) {
  const row = rowSchema(answer, rule.rows);
  if (!row || !rule.where.every(predicate => accepts(row, predicate))) return false;
  if (rule.aggregate === "count")
    return rule.field === undefined && Number.isSafeInteger(rule.value) && rule.value >= 0;
  if (!rule.field) return false;
  const measures = schemaAt(row, rule.field);
  return measures.length > 0 && measures.every(s => type(s) === "number");
}

function validAlignment(key, steps, sources) {
  const explicit = typeof key !== "string";
  const fields = explicit ? key.fields : steps.map(({ id }) => ({ id, field: key }));
  const distinct = new Set();
  let dimension;
  for (const { id, field, check } of fields) {
    const step = steps.find(s => s.id === id);
    if (!step || distinct.has(id)) return false;
    distinct.add(id);
    let schema = sources.get(id).answer;
    if (check !== undefined) {
      const rows = step.checks[check]?.rows;
      if (!rows) return false;
      schema = rowSchema(schema, rows);
    }
    const variants = schemaAt(schema, field);
    const kind = type(variants[0] ?? {});
    if (!(kind === "string" || kind === "number" || ((!explicit || key.kind === "identity") && kind === "boolean")) ||
        variants.some(s => type(s) !== kind) || (dimension && dimension !== kind)) return false;
    dimension = kind;
  }
  return true;
}

function compile(sources, { template, plan }) {
  const reject = (reason, step = null) => ({ valid: false, reason, step, sources: [], planSha256: null });
  if (!!template === !!plan) return reject("choose_template_or_plan");
  const item = template ? entries.find((entry) => entry.id === template)
    : entries.find((entry) => isDeepStrictEqual(entry.plan, plan)) ??
      // An unedited 1.4 export of a catalog question must not bypass its new
      // binding requirements just because the stored plan predates this flag.
      (plan.version === 2 && !plan.linked
        ? entries.find(entry => entry.plan.linked && isDeepStrictEqual(entry.plan, { ...plan, linked: true }))
        : undefined);
  if (template && !item) return reject("unknown_template");
  const selected = item?.plan ?? plan;
  const ids = new Set(), align = selected.align ?? [];
  if (new Set(align.map(digest)).size !== align.length) return reject("invalid_alignment");
  for (const [i, { id, args = {}, checks }] of selected.steps.entries()) {
    if (ids.has(id)) return reject("duplicate_source", i);
    ids.add(id);
    const source = sources.get(id);
    if (!source) return reject("source_not_selected", i);
    const properties = source.properties;
    if (Object.keys(args).some((key) => !Object.hasOwn(properties, key) ||
      (Object.hasOwn(properties[key], "const") && args[key] !== properties[key].const)) ||
      !source.input.safeParse(args).success) return reject("invalid_arguments", i);
    if (!checks.some((c) => !c.guard)) return reject("missing_predicate", i);
    const arrays = new Set();
    for (const rule of checks) {
      if (rule.rows) {
        if (!acceptsAggregate(source.answer, rule)) return reject("invalid_check", i);
        continue;
      }
      if (!schemaAt(source.answer, rule.field).length) return reject("invalid_field", i);
      if (!accepts(source.answer, rule)) return reject("invalid_check", i);
      if (selected.version === 2 && rule.field.includes("[]")) {
        const array = rule.field.split("[]")[0];
        if (arrays.has(array)) return reject("ambiguous_rows", i);
        arrays.add(array);
      }
    }
  }
  if (!orderPlan(selected.steps)) return reject("invalid_dependency");
  if (!align.every(key => validAlignment(key, selected.steps, sources))) return reject("invalid_alignment");
  if (!validSets(selected, sources, { rowSchema, schemaAt, type, accepts })) return reject("invalid_set");
  if (!validHypotheses(selected)) return reject("invalid_hypothesis");
  return { valid: true, step: null, reason: null, sources: [...ids], planSha256: digest(selected), selected, item };
}

function evaluate(answer, rule) {
  if (rule.rows) return evaluateAggregate(answer, rule);
  const { field, op, value, than } = rule;
  const target = than ? read(answer, than) : value;
  const [property, member] = field.split("[].");
  const data = read(answer, property);
  if (member && Array.isArray(data)) {
    const flags = data.map((row) => compare(read(row, member), op, target));
    const omitted = property === "rows" ? answer.rowSummary?.omittedRows ?? 0 : 0;
    const unknown = flags.filter((f) => f === null).length + omitted;
    const matches = flags.filter(Boolean).length;
    const firstMatchRow = flags.indexOf(true);
    return { ...rule, target, rows: flags.length + omitted, matches, unknown,
      ...(matches ? { firstMatchRow, actual: read(data[firstMatchRow], member) } : { actual: null }),
      outcome: observed(matches ? true : unknown || !flags.length ? null : false) };
  }
  const actual = op === "count_gt" && Array.isArray(data)
    ? data.length + (property === "rows" ? answer.rowSummary?.omittedRows ?? 0 : 0) : data;
  return { ...rule, target, actual, outcome: observed(compare(actual, op, target)) };
}
async function execute(sources, { selected, item, planSha256 }, signal, resolve) {
  const answers = new Map(), evidence = [], flags = [], blocked = [];
  let unknown = false;
  for (const { id, args = {}, checks, dependsOn = [], when } of orderPlan(selected.steps)) {
    const by = dependsOn.filter(dep => !answers.get(dep)?.checks.every(c => c.outcome === "observed"));
    if (when && !conditionHolds(answers, when)) by.push(when.id);
    if (by.length) {
      blocked.push({ id, by });
      unknown = true;
      continue;
    }
    if (signal.aborted) throw Error("cancelled");
    if (resolve) await resolve(id);
    const { tool } = sources.get(id);
    if (signal.aborted || Date.now() / 1000 >= tool.snapshot.validUntil) throw Error("snapshot_expired");
    const reply = await tool.invoke(args, signal);
    if (reply.isError || reply.structuredContent?.tool !== tool.descriptor.name) throw Error("invalid_report");
    const { answer, sourceSha256 } = reply.structuredContent.findings;
    const evaluated = checks.map((rule) => evaluate(answer, rule));
    answers.set(id, { answer, checks: evaluated, sourceSha256 });
    for (const rule of evaluated) {
      if (rule.outcome === "inconclusive" || (rule.guard && rule.outcome !== "observed")) unknown = true;
      if (!rule.guard) flags.push(rule.outcome === "observed");
    }
    evidence.push({ id, sourceSha256, startedAt: tool.snapshot.startedAt,
      resultSha256: digest(reply.structuredContent), checks: evaluated });
  }
  if (signal.aborted) throw Error("cancelled");
  if (evidence.some(({ id }) => Date.now() / 1000 >= sources.get(id).tool.snapshot.validUntil))
    throw Error("snapshot_expired");
  const aligned = (selected.align ?? []).map(key =>
    blocked.length && typeof key === "string"
      ? { field: key, matched: false } : evaluateAlignment(key, answers));
  const linked = selected.linked
    ? !blocked.length && verifyBinding(answers, new Map(selected.steps.map(({ id }) => [id, sources.get(id)]))) === true
    : undefined;
  unknown ||= linked === false || aligned.some(a => !a.matched);
  const sets = selected.sets?.map(rule => evaluateSet(rule, answers, !unknown));
  for (const check of sets ?? []) {
    if (check.outcome === "inconclusive") unknown = true;
    flags.push(check.outcome === "observed");
  }
  const hypotheses = selected.hypotheses && evaluateHypotheses(selected.hypotheses, answers, sets, !unknown);
  const matched = selected.match === "all" ? flags.every(Boolean) : flags.some(Boolean);
  return {
    planSha256, evidence, aligned, match: selected.match, ...(blocked.length && { blocked }),
    question: item?.question ?? "Do the selected conditions hold?",
    scope: item?.scope ?? "Confirm the selected populations, units and windows before interpretation.",
    ...(selected.linked && { linked }), ...(sets && { sets }), ...(hypotheses && { hypotheses }),
    outcome: unknown ? "inconclusive" : matched ? "observed" : "not_observed",
    limits: "Selected records and listed alignment fields only. Inspect a diagnostic only for missing detail. No causal inference." +
      (hypotheses ? " Rank orders unopposed support fractions for review only." : ""),
  };
}

function bindings(registry) {
  if (!registry.size || registry.size > 38) throw Error("invalid_config");
  const sources = new Map();
  for (const tool of registry.values()) {
    const { inputSchema, outputSchema } = tool.descriptor;
    const answer = outputSchema?.properties?.findings?.properties?.answer;
    if (sources.has(tool.id) || !answer || !tool.snapshot) throw Error("invalid_config");
    sources.set(tool.id, { tool, answer, properties: inputSchema.properties, input: z.fromJSONSchema(inputSchema) });
  }
  return sources;
}
function bind(name, description, input, findings, run, queryIssue) {
  return defineObservationTool({ id: "composition/" + name, name, description, input, findings, run, queryIssue });
}

export function compositionRegistry(registry) {
  const sources = bindings(registry);
  const selected = [...sources].map(([id, { tool }]) => ({ id, tool: tool.descriptor.name }))
    .sort((a, b) => a.id.localeCompare(b.id));
  const available = entries.filter((item) => item.plan.steps.every((step) => sources.has(step.id)));
  const tools = new Map(registry);
  const add = (tool) => tools.set(tool.descriptor.name, tool);
  add(bind("smart_query_catalog", "List selected diagnostics and runnable Smart Queries. Supply a template to inspect its plan.",
    z.strictObject({ template: name.optional() }), catalog, async ({ template }) => {
      const example = template ? available.find((t) => t.id === template) : available[0];
      if (template && !example) throw Error("unknown_template");
      return {
        selected, available: available.map(({ id, question, scope }) => ({ template: id, question, scope })),
        ...(example && { example: example.plan }),
        guide: "Use {template} or {plan}. Validate first. Choose 2–6 distinct selected IDs in version 2 (2–4 in v1). Match all or any. Use each tool's inputSchema for args and fields under findings.answer for checks. V1 rows[].field predicates can match different rows. V2 uses a single rows path and where filters on the same record before count, sum, min, max or avg. Use dependsOn for prerequisites. Guards must pass. Align IDs and time fields explicitly. Use sets to compare keyed populations, when to gate a step on a specific check, hypotheses to rank review priorities and linked for host-reviewed bindings.",
      };
    }));
  add(bind("smart_query_validate", "Check the plan against the selected snapshot schemas without invoking a diagnostic. Step numbers start at zero.",
    request, validation, async (args) => {
      const { selected, item, ...report } = compile(sources, args);
      return report;
    }));
  add(bind("smart_query_run", "Execute a validated template or plan over the read-only startup snapshot. Returns the outcome and check evidence. Run it alone first. Use individual diagnostics only for uncovered details.",
    request, result, (args, signal) => execute(sources, compile(sources, args), signal),
    (args) => {
      const report = compile(sources, args);
      return report.valid ? undefined : { field: "plan", hint: report.reason };
    }));
  return tools;
}

// Resolve only the declared sources, without any access to the host. Required
// arguments may be bound or narrowed by a host snapshot. Verify those at run time.
function prevalidate(raw) {
  const parsed = request.safeParse(raw);
  if (!parsed.success) throw Error("invalid_config");
  const { template, plan } = parsed.data;
  const selection = template ? entries.find(item => item.id === template)?.plan : plan;
  if (!selection) throw Error("invalid_config");
  const sources = new Map();
  for (const { id } of selection.steps) {
    const contract = diagnosticContracts().get(id);
    if (!contract) throw Error("invalid_config");
    const { answer, input } = contract;
    sources.set(id, { answer, properties: input.properties,
      input: z.fromJSONSchema({ ...input, required: [] }) });
  }
  const compiled = compile(sources, parsed.data);
  if (!compiled.valid) throw Error("invalid_config");
  return { sources, compiled, parsed: parsed.data };
}

export function collectionRequirements(raw) {
  const { compiled } = prevalidate(raw);
  return { plan: structuredClone(compiled.selected), planSha256: compiled.planSha256,
    sources: compiled.sources, order: orderPlan(compiled.selected.steps).map(step => step.id) };
}

export async function executeOnDemand(raw, load, signal) {
  const { sources, compiled, parsed } = prevalidate(raw);
  return execute(sources, compiled, signal, async id => {
    const tool = await load(id, signal);
    if (tool?.id !== id) throw Error("invalid_config");
    const bound = bindings(new Map([[id, tool]])).get(id);
    sources.set(id, bound);
    // The selected snapshot may further restrict the static input or answer.
    if (!compile(sources, parsed).valid) throw Error("invalid_config");
  });
}

export function checkFixedSources(raw, selection) {
  const ids = new Set(selection.map(source => source.id));
  if (collectionRequirements(raw).sources.some(id => !ids.has(id))) throw Error("invalid_config");
}

// Only use schema-checked field names and built-in catalog text in discovery.
// Filter values, arguments, aliases and host review data stay out of tools/list.
function describeQuery({ item, selected }, names) {
  const fields = new Set();
  for (const { checks } of selected.steps) {
    for (const check of checks) {
      for (const key of [check.field, check.than, check.rows]) if (key) fields.add(key);
      for (const { field } of check.where ?? []) fields.add(field);
    }
  }
  const aligned = new Set((selected.align ?? []).flatMap(key =>
    typeof key === "string" ? [key] : key.fields.map(ref => ref.field)));
  const scope = item?.question ?? "Saved checks on " + [...fields].slice(0, 12).join(", ") +
    (fields.size > 12 ? " and more" : "") + (aligned.size ? ". Alignment on " + [...aligned].join(", ") : "") + ".";
  return scope + " For this combined question call this tool alone first. It already evaluates " +
    names.join(", ") + " and returns the outcome and per-check evidence. Verify the criteria in the result. " +
    "Do not call those diagnostics in parallel. Request only missing detail afterward.";
}

export function savedQueryDescription(raw) {
  const { compiled } = prevalidate(raw);
  return describeQuery(compiled, compiled.sources.map(id => diagnosticContracts().get(id).name));
}

export function fixedCompositionRegistry(registry, raw, { withDetails = false } = {}) {
  const parsed = request.safeParse(raw);
  if (!parsed.success) throw Error("invalid_config");
  const sources = bindings(registry);
  const compiled = compile(sources, parsed.data);
  if (!compiled.valid) throw Error("invalid_config");
  const diagnostics = compiled.sources.map(id => sources.get(id).tool);
  const tool = bind("smart_query_saved", describeQuery(compiled, diagnostics.map(d => d.descriptor.name)),
    z.strictObject({}), result, (_, signal) => execute(sources, compiled, signal));
  const tools = new Map([[tool.descriptor.name, { ...tool, diagnostics }]]);
  if (withDetails === true) {
    for (const diagnostic of diagnostics) tools.set(diagnostic.descriptor.name, diagnostic);
  }
  return tools;
}
