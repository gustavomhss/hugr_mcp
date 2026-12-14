import { createHash } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import { z } from "zod";
import { canonical } from "../history.mjs";
import { defineObservationTool } from "../../src/observation-tool.ts";
import { compositionCatalog } from "./catalog.mjs";

export { compositionCatalog };
const entries = compositionCatalog();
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
const plan = z.strictObject({
  version: z.literal(1), match: z.enum(["all", "any"]),
  steps: z.array(step).min(2).max(4),
  align: z.array(path).max(4).optional(),
});
const request = z.strictObject({ template: name.optional(), plan: plan.optional() });
const sha = z.string().regex(/^[a-f0-9]{64}$/);
const digest = (value) => createHash("sha256").update(JSON.stringify(canonical(value))).digest("hex");
const failure = z.enum(["choose_template_or_plan", "unknown_template", "source_not_selected", "invalid_arguments",
  "duplicate_source", "invalid_check", "invalid_alignment", "missing_predicate", "invalid_field"]);
const validation = z.strictObject({
  valid: z.boolean(), reason: failure.nullable(), step: z.int().nonnegative().nullable(),
  sources: z.array(id).max(4), planSha256: sha.nullable(),
});
const catalog = z.strictObject({
  selected: z.array(z.strictObject({ id, tool: name })).max(38),
  available: z.array(z.strictObject({ template: name, question: z.string(), scope: z.string() })).max(entries.length),
  example: plan.optional(), guide: z.string(),
});
const judgment = z.enum(["observed", "not_observed", "inconclusive"]);
const result = z.strictObject({
  outcome: judgment, planSha256: sha, question: z.string(), scope: z.string(), match: z.enum(["all", "any"]),
  aligned: z.array(z.strictObject({ field: path, matched: z.boolean() })).max(4),
  evidence: z.array(z.strictObject({
    id, sourceSha256: sha, resultSha256: sha, startedAt: z.int().nonnegative(),
    checks: z.array(check.extend({
      outcome: judgment, actual: scalar.nullable(), target: scalar.nullable(),
      rows: z.int().nonnegative().optional(), matches: z.int().nonnegative().optional(),
      unknown: z.int().nonnegative().optional(), firstMatchRow: z.int().nonnegative().optional(),
    })).max(4),
  })).max(4),
  limits: z.string(),
});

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
function compile(sources, { template, plan }) {
  const reject = (reason, step = null) => ({ valid: false, reason, step, sources: [], planSha256: null });
  if (!!template === !!plan) return reject("choose_template_or_plan");
  const item = template ? entries.find((entry) => entry.id === template)
    : entries.find((entry) => isDeepStrictEqual(entry.plan, plan));
  if (template && !item) return reject("unknown_template");
  const selected = item?.plan ?? plan;
  const ids = new Set(), align = selected.align ?? [];
  if (new Set(align).size !== align.length) return reject("invalid_alignment");
  const dimensions = new Map();
  for (const [i, { id, args = {}, checks }] of selected.steps.entries()) {
    if (ids.has(id)) return reject("duplicate_source", i);
    ids.add(id);
    const source = sources.get(id);
    if (!source) return reject("source_not_selected", i);
    const properties = source.tool.descriptor.inputSchema.properties;
    if (Object.keys(args).some((key) => !Object.hasOwn(properties, key) ||
      (Object.hasOwn(properties[key], "const") && args[key] !== properties[key].const)) ||
      !source.input.safeParse(args).success) return reject("invalid_arguments", i);
    if (!checks.some((c) => !c.guard)) return reject("missing_predicate", i);
    for (const rule of checks) {
      if (!schemaAt(source.answer, rule.field).length) return reject("invalid_field", i);
      if (!accepts(source.answer, rule)) return reject("invalid_check", i);
    }
    for (const key of align) {
      const schemas = schemaAt(source.answer, key);
      const kind = type(schemas[0] ?? {});
      if (!["string", "boolean", "number"].includes(kind) || schemas.some((s) => type(s) !== kind) ||
        (dimensions.has(key) && dimensions.get(key) !== kind)) return reject("invalid_alignment", i);
      dimensions.set(key, kind);
    }
  }
  return { valid: true, step: null, reason: null, sources: [...ids], planSha256: digest(selected), selected, item };
}

function read(object, path) {
  return path.split(".").reduce((v, k) => v && typeof v === "object" && Object.hasOwn(v, k) ? v[k] : null, object);
}
function evaluate(answer, rule) {
  const { field, op, value, than } = rule;
  const target = than ? read(answer, than) : value;
  const [property, member] = field.split("[].");
  const data = read(answer, property);
  const compare = (x) => {
    if (x == null || target == null || typeof x !== typeof target) return null;
    if (op === "eq") {
      if (x !== target && ["unknown", "inconclusive", "conflicting_evidence", "unavailable"].includes(x)) return null;
      return x === target;
    }
    return op === "lt" ? x < target : x > target;
  };
  const observed = (v) => v === null ? "inconclusive" : v ? "observed" : "not_observed";
  if (member && Array.isArray(data)) {
    const flags = data.map((row) => compare(read(row, member)));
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
  return { ...rule, target, actual, outcome: observed(compare(actual)) };
}
async function execute(sources, { selected, item, planSha256 }, signal) {
  const answers = [], evidence = [], flags = [];
  let unknown = false;
  for (const { id, args = {}, checks } of selected.steps) {
    const { tool } = sources.get(id);
    if (signal.aborted || Date.now() / 1000 >= tool.snapshot.validUntil) throw Error("snapshot_expired");
    const reply = await tool.invoke(args, signal);
    if (reply.isError || reply.structuredContent?.tool !== tool.descriptor.name) throw Error("invalid_report");
    const { answer, sourceSha256 } = reply.structuredContent.findings;
    answers.push(answer);
    const evaluated = checks.map((rule) => evaluate(answer, rule));
    for (const rule of evaluated) {
      if (rule.outcome === "inconclusive" || (rule.guard && rule.outcome !== "observed")) unknown = true;
      if (!rule.guard) flags.push(rule.outcome === "observed");
    }
    evidence.push({ id, sourceSha256, startedAt: tool.snapshot.startedAt,
      resultSha256: digest(reply.structuredContent), checks: evaluated });
  }
  const aligned = (selected.align ?? []).map((field) => {
    const first = read(answers[0], field);
    return { field, matched: first != null && answers.every((answer) => read(answer, field) === first) };
  });
  const matched = selected.match === "all" ? flags.every(Boolean) : flags.some(Boolean);
  return {
    planSha256, evidence, aligned, match: selected.match,
    question: item?.question ?? "Do the selected conditions hold?",
    scope: item?.scope ?? "Confirm the selected populations, units and windows before interpretation.",
    outcome: unknown || aligned.some((a) => !a.matched) ? "inconclusive" : matched ? "observed" : "not_observed",
    limits: "Predicates describe only the selected records. Check original diagnostics for omissions. Alignment covers listed fields only. No causal inference.",
  };
}

function bindings(registry) {
  if (!registry.size || registry.size > 38) throw Error("invalid_config");
  const sources = new Map();
  for (const tool of registry.values()) {
    const { inputSchema, outputSchema } = tool.descriptor;
    const answer = outputSchema?.properties?.findings?.properties?.answer;
    if (sources.has(tool.id) || !answer || !tool.snapshot) throw Error("invalid_config");
    sources.set(tool.id, { tool, answer, input: z.fromJSONSchema(inputSchema) });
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
        guide: "Use {template} or {plan}. Set version 1 and match all or any. Choose 2–4 distinct selected IDs. Use each tool's inputSchema for args and fields under findings.answer for checks. Use rows[].field for any matching row, count_gt for array size, than for the same numeric metric in another group. Guards must pass. Align equal fields across sources. Validate first.",
      };
    }));
  add(bind("smart_query_validate", "Check the plan against the selected snapshot schemas without invoking a diagnostic. Step numbers start at zero.",
    request, validation, async (args) => {
      const { selected, item, ...report } = compile(sources, args);
      return report;
    }));
  add(bind("smart_query_run", "Execute a validated template or declarative plan over the selected read-only startup snapshot.",
    request, result, (args, signal) => execute(sources, compile(sources, args), signal),
    (args) => {
      const report = compile(sources, args);
      return report.valid ? undefined : { field: "plan", hint: report.reason };
    }));
  return tools;
}

// Reject malformed fixed requests and missing sources before any startup read.
// Field and argument checks still use the resolved snapshot-specific schemas.
export function checkFixedSources(raw, selection) {
  const parsed = request.safeParse(raw);
  if (!parsed.success) throw Error("invalid_config");
  const { template, plan } = parsed.data;
  if (!!template === !!plan) throw Error("invalid_config");
  const steps = (template ? entries.find(item => item.id === template)?.plan : plan)?.steps;
  const ids = new Set(selection.map(source => source.id));
  if (!steps || steps.some(step => !ids.delete(step.id))) throw Error("invalid_config");
}

export function fixedCompositionRegistry(registry, raw) {
  const parsed = request.safeParse(raw);
  if (!parsed.success) throw Error("invalid_config");
  const sources = bindings(registry);
  const compiled = compile(sources, parsed.data);
  if (!compiled.valid) throw Error("invalid_config");
  const tool = bind("smart_query_saved", compiled.item?.question ?? "Check the host's fixed read-only Smart Query.",
    z.strictObject({}), result, (_, signal) => execute(sources, compiled, signal));
  return new Map([[tool.descriptor.name, tool]]);
}
