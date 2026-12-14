// Reviewed local operators only. A portable plan selects roles and checks.
// The host owns the evidence. Nothing in this document can request a read.
import { createHash } from "node:crypto";
import { z } from "zod";
import { defineObservationTool } from "../../src/observation-tool.ts";
import { canonical } from "../history.mjs";
import { loadBytes } from "../files.mjs";
import { parseUniqueJSON } from "../candidates/01-data/json.mjs";
import { read, compare, observed } from "./v2.mjs";
import { analysis as delivery } from "./delivery-recovery.mjs";
import { analysis as rollout } from "./rollout-exposure.mjs";
import { analysis as settlement } from "./settlement-reconciliation.mjs";
import deliveryDemo from "../../examples/delivery-recovery.json" with { type: "json" };
import rolloutDemo from "../../examples/rollout-exposure.json" with { type: "json" };
import settlementDemo from "../../examples/settlement-reconciliation.json" with { type: "json" };

const entries = new Map([delivery, rollout, settlement].map(item => [item.id, item]));
const examples = new Map([deliveryDemo, rolloutDemo, settlementDemo].map(item => [item.analysis, item]));
const digest = data => createHash("sha256").update(JSON.stringify(canonical(data))).digest("hex");
const valid = ok => { if (!ok) throw Error("invalid_config"); };
const sha = z.string().regex(/^[a-f0-9]{64}$/);
const alias = z.string().regex(/^[a-zA-Z][a-zA-Z0-9_-]{0,63}$/).refine(k => !["constructor","prototype"].includes(k));
const judgment = z.enum(["observed", "not_observed", "inconclusive"]);
const rule = z.strictObject({
  field: z.string().max(120).regex(/^[A-Za-z][A-Za-z0-9_]*(\.[A-Za-z][A-Za-z0-9_]*){0,5}$/),
  op: z.enum(["eq","lt","gt"]), value: z.number(),
});
const plan = z.strictObject({
  version: z.literal(1), analysis: z.string(),
  bindings: z.record(alias, alias), checks: z.array(rule).min(1).max(6).optional(),
});
const host = z.strictObject({ version: z.literal(1), sources: z.record(alias, z.unknown()) });
const document = plan.extend({ sources: host.shape.sources });
const trace = z.strictObject({
  mode: z.enum(["host","demo","cloudwatch"]), planSha256: sha, snapshotSha256: sha,
  sources: z.array(z.strictObject({ role: z.string(), sourceSha256: sha,
    diagnosticSha256: sha.optional(), startedAt: z.int().nonnegative().optional() })).min(1).max(6),
  providerReads: z.int().min(0).max(64), resultSha256: sha,
});
const checks = z.array(rule.extend({ actual: z.number().nullable(), outcome: judgment })).min(1).max(6);

// Only schema-declared numeric leaves are selectable. Arrays, free-form
// maps and provider labels cannot turn into host-defined output fields.
function numericFields(schema) {
  const paths = new Set();
  function visit(node, path) {
    if (path.length > 6) return;
    for (const option of node.anyOf ?? node.oneOf ?? []) visit(option, path);
    if (node.type === "number" || node.type === "integer") paths.add(path.join("."));
    for (const [k, v] of Object.entries(node.properties ?? {})) visit(v, [...path, k]);
  }
  visit(z.toJSONSchema(schema, { io: "output" }), []);
  return [...paths].sort();
}

export function analysisCatalog() {
  return [...entries.values()].map(({ id, question, scope, inputs }) => ({
    id, question, scope, roles: Object.keys(inputs), tool: "sq_" + id,
  }));
}

export function analysisExample(id) {
  valid(examples.has(id));
  return structuredClone(examples.get(id));
}

export function analysisSchema(id) {
  const entry = entries.get(id);
  valid(entry);
  const schema = s => z.toJSONSchema(s, { io: "input" });
  return {
    plan: schema(plan), roles: Object.fromEntries(Object.entries(entry.inputs).map(([k, s]) => [k, schema(s)])),
    checkFields: numericFields(entry.output), findings: z.toJSONSchema(findingsSchema(entry), { io: "output" }),
  };
}

export async function readAnalysisFile(path, allowQuestion = false) {
  const bytes = await loadBytes(path);
  const raw = parseUniqueJSON(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
  if (allowQuestion && !Object.hasOwn(raw ?? {}, "analysis")) valid(bytes.length <= 32768);
  return raw;
}

function findingsSchema(entry) {
  return z.strictObject({
    analysis: z.literal(entry.id), outcome: judgment, result: entry.output, checks: checks.optional(), trace,
  });
}

// Accept either a single private document or a portable plan plus a
// separate host. A portable document must never override host evidence.
function compile(raw, selection, observations) {
  const parsed = selection === undefined ? document.parse(raw) :
    { ...plan.parse(raw), sources: host.parse(selection).sources };
  const { sources, ...request } = parsed;
  const item = entries.get(request.analysis);
  valid(item);
  const roles = Object.keys(item.inputs);
  valid(roles.length === Object.keys(request.bindings).length && roles.length === Object.keys(sources).length &&
    new Set(Object.values(request.bindings)).size === roles.length);
  if (request.checks) {
    const allowed = new Set(numericFields(item.output));
    valid(request.checks.every(c => allowed.has(c.field)));
  }
  const evidence = [], inputs = {};
  for (const role of roles) {
    const key = request.bindings[role];
    valid(Object.hasOwn(request.bindings, role) && Object.hasOwn(sources, key));
    inputs[role] = item.inputs[role].parse(sources[key]);
    evidence.push({ role, sourceSha256: digest(sources[key]), ...observations?.[role] });
  }
  const planSha256 = digest(request);
  return { item, request, inputs, evidence, planSha256, snapshotSha256: digest({ planSha256, evidence }) };
}

export function analysisPlan(raw, selection) {
  const { item, request, planSha256, snapshotSha256 } = compile(raw, selection);
  return { analysis: item.id, question: item.question, scope: item.scope, roles: Object.keys(item.inputs),
    checks: request.checks ?? [], planSha256, snapshotSha256, maxProviderReads: 0 };
}

export async function analysisTool(raw, { selection, pin, mode = "host", providerReads = 0, observations } = {}) {
  const { item, request, inputs, evidence, planSha256, snapshotSha256 } = compile(raw, selection, observations);
  if (pin !== undefined && snapshotSha256 !== pin) throw Error("profile_changed");
  const result = await item.evaluate(inputs);
  // An operator may have enough evidence for its primary question and only
  // partial information for a secondary threshold. Never infer a safe zero.
  const incomplete = result.outcome === "inconclusive" || result.gaps?.length > 0 ||
    result.metrics?.unresolvedPeriods > 0;
  const evaluated = request.checks?.map(c => {
    const value = read(result, c.field);
    const actual = Number.isFinite(value) ? value : null;
    return { ...c, actual, outcome: incomplete ? "inconclusive" :
      observed(compare(actual, c.op, c.value)) };
  });
  const outcome = !evaluated ? result.outcome :
    evaluated.some(c => c.outcome === "inconclusive") ? "inconclusive" :
    observed(evaluated.every(c => c.outcome === "observed"));
  const report = { analysis: item.id, outcome, result, ...(evaluated && { checks: evaluated }) };
  const provenance = { mode, planSha256, snapshotSha256, sources: evidence, providerReads };
  const findings = { ...report, trace: { ...provenance, resultSha256: digest({ ...report, trace: provenance }) } };
  return defineObservationTool({
    id: "analysis/" + item.id, name: "sq_" + item.id,
    description: item.question + " " + item.scope + " Fixed read-only snapshot." +
      (evaluated ? " Outer outcome evaluates the host checks. See result for the underlying analysis." : ""),
    input: z.strictObject({}), findings: findingsSchema(item), run: async () => findings,
  });
}

export async function analysisReport(tool) {
  const reply = await tool.invoke({}, new AbortController().signal);
  if (reply.isError) throw Error("invalid_report");
  return reply.structuredContent.findings;
}
