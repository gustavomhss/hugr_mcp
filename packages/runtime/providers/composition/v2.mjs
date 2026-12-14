// Version 2 extends the snapshot evaluator. No command, URL, file or expression
// is evaluated here. Only fields on the published diagnostic answer are read.
import { z } from "zod";

export function graphSchemas({ id, path, scalar, step, check }) {
  const op = z.enum(["eq", "gt", "lt"]);
  const aggregate = z.strictObject({
    rows: path,
    where: z.array(z.strictObject({ field: path, op, value: scalar })).max(4),
    aggregate: z.enum(["count", "sum", "min", "max", "avg"]),
    field: path.optional(),
    op, value: z.number(), guard: z.boolean().optional(),
  });
  const alignment = z.strictObject({
    kind: z.enum(["identity", "time"]),
    fields: z.array(z.strictObject({
      id, field: path,
      // A row reference must select exactly one record from this aggregate.
      check: z.int().min(0).max(3).optional(),
    })).min(2).max(6),
  });
  const graph = z.strictObject({
    version: z.literal(2), match: z.enum(["all", "any"]),
    steps: z.array(step.extend({
      checks: z.array(z.union([check, aggregate])).min(1).max(4),
      dependsOn: z.array(id).min(1).max(5).optional(),
    })).min(2).max(6),
    align: z.array(z.union([path, alignment])).max(4).optional(),
  });
  return { graph, aggregate, alignment };
}

// Stable topological traversal. Reject cycles, duplicate links and dangling
// references before invoking any diagnostic. The plan retains its original order.
export function orderSteps(steps) {
  const done = new Set(), order = [];
  for (const { dependsOn = [] } of steps)
    if (new Set(dependsOn).size !== dependsOn.length) return null;
  while (order.length < steps.length) {
    const ready = steps.find(s => !done.has(s.id) &&
      (s.dependsOn ?? []).every(id => done.has(id)));
    if (!ready) return null;
    done.add(ready.id);
    order.push(ready);
  }
  return order;
}

export function read(object, path) {
  return path.split(".").reduce((v, k) => v && typeof v === "object" && Object.hasOwn(v, k) ? v[k] : null, object);
}

const missing = new Set(["unknown", "inconclusive", "conflicting_evidence", "unavailable"]);
export function compare(x, op, target) {
  if (x == null || target == null || typeof x !== typeof target) return null;
  if (op === "eq") {
    if (x !== target && missing.has(x)) return null;
    return x === target;
  }
  return op === "lt" ? x < target : x > target;
}
export const observed = v => v === null ? "inconclusive" : v ? "observed" : "not_observed";

// A missing value matters only if the row could still satisfy every filter.
function eligible(row, where) {
  let unknown = false;
  for (const { field, op, value } of where) {
    const match = compare(read(row, field), op, value);
    if (match === false) return false;
    if (match === null) unknown = true;
  }
  return unknown ? null : true;
}

function reduce(values, aggregate) {
  if (aggregate === "count") return values.length;
  if (!values.length) return null;
  if (aggregate === "max") return Math.max(...values);
  if (aggregate === "min") return Math.min(...values);
  let sum = 0;
  for (const value of values) {
    sum += value;
    if (!Number.isFinite(sum) || Math.abs(sum) > Number.MAX_SAFE_INTEGER) return null;
  }
  return aggregate === "avg" ? sum / values.length : sum;
}

export function evaluateAggregate(answer, rule) {
  const rows = read(answer, rule.rows);
  const omitted = rule.rows === "rows" ? answer.rowSummary?.omittedRows ?? 0 : 0;
  const values = [];
  let unknown = omitted, firstMatchRow;
  if (Array.isArray(rows)) {
    for (const [index, row] of rows.entries()) {
      const match = eligible(row, rule.where);
      if (match === false) continue;
      const value = rule.aggregate === "count" ? 1 : read(row, rule.field);
      if (match === null || !Number.isFinite(value) || Math.abs(value) > Number.MAX_SAFE_INTEGER) {
        unknown++;
        continue;
      }
      firstMatchRow ??= index;
      values.push(value);
    }
  }
  // Empty source data is distinct from zero matches in a populated source.
  const full = Array.isArray(rows) && (rows.length > 0 || answer.complete === true) &&
    answer.complete !== false && answer.coverage !== "partial" && !unknown;
  const actual = full ? reduce(values, rule.aggregate) : null;
  return { ...rule, target: rule.value, rowCount: (rows?.length ?? 0) + omitted,
    matches: values.length, unknown, ...(firstMatchRow !== undefined && { firstMatchRow }),
    actual, outcome: observed(compare(actual, rule.op, rule.value)) };
}

// Exact matches only. Field names can differ. Raw identities are not echoed.
const timestamp = z.iso.datetime({ offset: true });
export function evaluateAlignment(key, answers) {
  const explicit = typeof key !== "string";
  const fields = explicit ? key.fields : [...answers.keys()].map(id => ({ id, field: key }));
  const values = fields.map(({ id, field, check }) => {
    const item = answers.get(id);
    if (!item) return null;
    if (check === undefined) return read(item.answer, field);
    const rule = item.checks[check];
    if (rule.matches !== 1 || rule.unknown || rule.actual === null) return null;
    return read(read(item.answer, rule.rows)[rule.firstMatchRow], field);
  });
  const [first] = values;
  let matched = first != null && values.every(value => value === first);
  if (explicit && matched) {
    matched = typeof first === "string"
      ? key.kind === "time" ? timestamp.safeParse(first).success : !!first.trim() && !missing.has(first)
      : (key.kind === "identity" && typeof first === "boolean") ||
          (Number.isSafeInteger(first) && (key.kind !== "time" || first >= 0));
  }
  return explicit ? { ...key, matched } : { field: key, matched };
}
