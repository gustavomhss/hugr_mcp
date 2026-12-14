// Only compare bounded projections of checked answers. Keys, rows and group
// labels stay inside the evaluator. Evidence references zero-based indices.
import { z } from "zod";
import { read, compare, observed } from "./v2.mjs";

const operation = z.enum(["join", "intersection", "difference", "dedup", "group_by"]);
const op = z.enum(["eq", "gt", "lt"]);
const count = z.int().nonnegative();
const size = z.strictObject({ rows: count, selected: count, distinct: count });
const trouble = z.enum(["scope", "unavailable", "incomplete", "unknown_filter", "invalid_key",
  "duplicate_key", "incompatible_dimensions", "limit"]);

export function setSchemas({ id, path, alias, aggregate, judgment }) {
  const input = z.strictObject({ id, rows: path, key: path, where: aggregate.shape.where.optional() });
  const rule = z.strictObject({
    name: alias, operation, left: input, right: input.optional(), op, value: count,
  });
  const output = z.strictObject({
    name: alias, operation, op, target: count, actual: count.nullable(), outcome: judgment,
    reason: trouble.optional(), left: size.optional(), right: size.optional(),
    pairs: z.array(z.strictObject({ left: count, right: count })).max(8).optional(),
    groups: z.array(z.strictObject({ firstRow: count, count })).max(8).optional(),
    omitted: count.optional(), leftOnly: count.optional(), rightOnly: count.optional(),
  });
  return { sets: z.array(rule).min(1).max(4).optional(), results: z.array(output).min(1).max(4).optional() };
}

const binary = new Set(["join", "intersection", "difference"]);
export function validSets(plan, sources, { rowSchema, schemaAt, type, accepts }) {
  const ids = new Set(plan.steps.map(step => step.id));
  function keyType(side) {
    if (!ids.has(side.id)) return;
    const row = rowSchema(sources.get(side.id).answer, side.rows);
    if (!row || !(side.where ?? []).every(rule => accepts(row, rule))) return;
    const keys = schemaAt(row, side.key);
    if (!keys.length || !keys.every(key => type(key) === type(keys[0]))) return;
    if (["string", "number"].includes(type(keys[0]))) return type(keys[0]);
  }
  const names = new Set();
  for (const { name, operation, left, right } of plan.sets ?? []) {
    if (names.has(name) || binary.has(operation) !== !!right) return false;
    names.add(name);
    const kind = keyType(left);
    if (!kind) return false;
    if (!right) continue;
    if (keyType(right) !== kind || left.key.split(".").at(-1) !== right.key.split(".").at(-1)) return false;
    // A normal predicate over a count cannot link two unrelated tables.
    if (left.id !== right.id && !plan.align?.some(link => typeof link === "string" ||
      link.kind === "identity" && [left.id, right.id].every(id => link.fields.some(ref => ref.id === id)))) return false;
  }
  return true;
}

const placeholders = new Set(["unknown", "unavailable", "inconclusive", "conflicting_evidence", "missing", "unmapped"]);
const usable = k => typeof k === "string"
  ? k.length <= 160 && !!k.trim() && !placeholders.has(k.trim().toLowerCase()) : Number.isSafeInteger(k);

function incomplete(data) {
  return data.complete === false || data.truncated === true || data.hasMore === true ||
    data.partial === true || data.rowSummary?.omittedRows > 0 ||
    (typeof data.coverage === "string" && data.coverage !== "complete") ||
    data.coverage?.noHistory > 0 || data.coverage?.conflict > 0 ||
    Object.entries(data).some(([key, value]) => /^more[A-Z]/.test(key) && value === true);
}

function table({ id, rows, key, where = [] }, answers) {
  const answer = answers.get(id)?.answer;
  const data = read(answer, rows);
  if (!Array.isArray(data)) return { reason: "unavailable" };
  if (data.length > 2048) return { reason: "limit" };
  if (incomplete(answer) || (!data.length && answer.complete !== true && answer.coverage !== "complete"))
    return { reason: "incomplete" };
  let selected = 0;
  const dimensions = {};
  for (const field of ["unit", "currency", "live"]) {
    if (Object.hasOwn(answer, field)) dimensions[field] = answer[field];
  }
  const keys = new Map();
  for (const [i, row] of data.entries()) {
    const matches = where.map(rule => compare(read(row, rule.field), rule.op, rule.value));
    if (matches.includes(false)) continue;
    if (matches.includes(null)) return { reason: "unknown_filter" };
    const k = read(row, key);
    if (!usable(k)) return { reason: "invalid_key" };
    // Row-level denominations can differ even under an apparently common
    // top-level scope. Never collapse the same key across such populations.
    for (const field of ["unit", "currency", "live"]) {
      if (!Object.hasOwn(row, field)) continue;
      const observed = row[field];
      if (!(usable(observed) || field === "live" && typeof observed === "boolean") ||
          Object.hasOwn(dimensions, field) && dimensions[field] !== observed)
        return { reason: "incompatible_dimensions" };
      dimensions[field] = observed;
    }
    selected++;
    if (keys.has(k)) keys.get(k).count++;
    else keys.set(k, { firstRow: i, count: 1 });
  }
  return { answer: { ...answer, ...dimensions }, keys, size: { rows: data.length, selected, distinct: keys.size } };
}

function compatible(a, b) {
  // No implicit conversion of units or currencies. These common dimensions
  // must agree even if a plan author accidentally omits one from align.
  for (const field of ["currency", "unit", "live", "account", "accountId", "projectId", "project",
    "environment", "region", "since", "window.start", "window.end"]) {
    const left = read(a, field), right = read(b, field);
    if (left === null && right === null && !Object.hasOwn(a, field) && !Object.hasOwn(b, field)) continue;
    if (left !== right || !(usable(left) || typeof left === "boolean")) return false;
  }
  return true;
}

export function evaluateSet({ name, operation, left, right, op, value }, answers, validScope) {
  const base = { name, operation, op, target: value };
  const fail = reason => ({ ...base, outcome: "inconclusive", actual: null, reason });
  if (!validScope) return fail("scope");
  const a = table(left, answers);
  if (a.reason) return fail(a.reason);
  const report = { ...base, left: a.size };
  let actual = a.keys.size;
  if (right) {
    const b = table(right, answers);
    if (b.reason) return fail(b.reason);
    if (!compatible(a.answer, b.answer)) return fail("incompatible_dimensions");
    if (operation === "join" && [a, b].some(side => side.size.selected !== side.size.distinct))
      return fail("duplicate_key");
    const keys = [...a.keys.keys()].filter(key => b.keys.has(key));
    report.right = b.size;
    report.leftOnly = a.keys.size - keys.length;
    report.rightOnly = b.keys.size - keys.length;
    actual = operation === "difference" ? report.leftOnly : keys.length;
    if (operation === "join") {
      report.pairs = keys.slice(0, 8).map(key => ({
        left: a.keys.get(key).firstRow, right: b.keys.get(key).firstRow,
      }));
      report.omitted = actual - report.pairs.length;
    }
  } else if (operation === "group_by") {
    report.groups = [...a.keys.values()].sort((a, b) => b.count - a.count || a.firstRow - b.firstRow).slice(0, 8);
    report.omitted = actual - report.groups.length;
  }
  return { ...report, actual, outcome: observed(compare(actual, op, value)) };
}
