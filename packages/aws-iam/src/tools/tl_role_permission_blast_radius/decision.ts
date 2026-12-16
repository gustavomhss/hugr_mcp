import { z } from "zod";

export const description = "Which permission or trust clauses differ from the approved role revision? Pseudonymous document references only, no effective access or impact inference.";
const alias = z.string().min(1).max(24).regex(/^[A-Za-z0-9_-]+$/);
export const input = z.strictObject({
  roleAlias: alias.describe("Role alias within the host scope"),
  approvedRevision: alias.describe("Approved baseline document revision"),
});
const clause = z.strictObject({
  policy: alias, clause: alias, effect: z.enum(["allow", "deny"]),
  actions: alias.describe("Stable alias of the action set"),
  scope: alias.describe("Stable alias of resource set for permissions or principal set for trust"),
  condition: alias.nullable().describe("Stable condition alias, null for explicit absence"),
});
const collection = z.strictObject({
  coverage: z.enum(["complete", "partial", "unavailable"]),
  rows: z.array(clause).max(12),
  completePolicy: alias.optional(),
}).refine(c => c.completePolicy === undefined || (c.coverage === "partial" &&
  c.rows.length > 0 && c.rows.every(r => r.policy === c.completePolicy)));
export const source = z.strictObject({
  scopeAlias: alias, roleAlias: alias, currentRevision: alias,
  revisions: z.array(z.strictObject({
    id: alias, at: z.int().min(0).max(253402300799).describe("Version timestamp in Unix seconds"),
    permissions: collection, trust: collection,
  })).max(4),
});
const statementNumber = z.int().min(1).max(12).nullable();
const change = z.strictObject({
  beforeStatement: statementNumber.optional(), afterStatement: statementNumber.optional(),
  policy: alias, clause: alias,
  fields: z.array(z.enum(["added", "removed", "effect", "actions", "scope",
    "condition_added", "condition_removed", "condition_changed"])).min(1).max(4),
});
const axis = z.strictObject({
  state: z.enum(["changed", "unchanged", "incomplete", "conflict", "unknown"]),
  changes: z.array(change).max(24),
  completePolicy: alias.optional(),
});
const verdict = z.enum(["different", "same", "incomplete", "conflict"]);
const review = z.strictObject({
  id: alias, permissions: verdict, trust: verdict,
});
export const answer = z.strictObject({
  currentRevision: alias.nullable(),
  comparison: z.enum(["matched", "role_mismatch", "revision_missing", "revision_conflict", "invalid_chronology"]),
  permissions: axis, trust: axis,
  approval: z.strictObject({
    current: review, intervening: z.array(review).max(2),
  }).optional().describe("Comparison to the approval for each supplied revision strictly between the endpoints and the current record"),
});
type Clause = z.infer<typeof clause>;
type Collection = z.infer<typeof collection>;
type Axis = z.infer<typeof axis>;
type Result = z.infer<typeof answer>;

function index(rows: Clause[]) {
  const map = new Map<string, Clause>();
  for (const row of rows) {
    const key = row.policy + "/" + row.clause;
    const prior = map.get(key);
    if (prior && (prior.effect !== row.effect || prior.actions !== row.actions ||
      prior.scope !== row.scope || prior.condition !== row.condition)) return null;
    map.set(key, row);
  }
  return map;
}

function compare(before: Collection, after: Collection): Axis {
  const left = index(before.rows), right = index(after.rows);
  if (!left || !right) return { state: "conflict", changes: [] };
  if (before.coverage === "unavailable" || after.coverage === "unavailable")
    return { state: "incomplete", changes: [] };
  const completePolicy = before.completePolicy === after.completePolicy ? before.completePolicy : undefined;
  const changes: Axis["changes"] = [];
  for (const key of [...new Set([...left.keys(), ...right.keys()])].sort()) {
    const a = left.get(key), b = right.get(key);
    const fields: z.infer<typeof change>["fields"] = [];
    if (a && b) {
      for (const field of ["effect", "actions", "scope"] as const)
        if (a[field] !== b[field]) fields.push(field);
      if (a.condition !== b.condition)
        fields.push(a.condition === null ? "condition_added" : b.condition === null ? "condition_removed" : "condition_changed");
    } else if (!a && (before.coverage === "complete" || completePolicy)) fields.push("added");
    else if (!b && (after.coverage === "complete" || completePolicy)) fields.push("removed");
    const row = a ?? b!;
    if (fields.length) changes.push({
      policy: row.policy, clause: row.clause, fields,
      ...(completePolicy ? {
        beforeStatement: a ? before.rows.indexOf(a) + 1 : null,
        afterStatement: b ? after.rows.indexOf(b) + 1 : null,
      } : {}),
    });
  }
  const partial = before.coverage !== "complete" || after.coverage !== "complete";
  return { state: partial ? "incomplete" : changes.length ? "changed" : "unchanged", changes,
    ...(completePolicy ? { completePolicy } : {}) };
}

function disposition(axis: Axis): z.infer<typeof verdict> {
  if (axis.changes.length) return "different";
  if (axis.state === "unchanged") return "same";
  return axis.state === "conflict" ? "conflict" : "incomplete";
}

export function analyze(query: z.infer<typeof input>, data: z.infer<typeof source>): Result {
  const { roleAlias, approvedRevision } = input.parse(query);
  const host = source.parse(data);
  const unresolved = (comparison: Result["comparison"]): Result => ({
    comparison, currentRevision: null,
    permissions: { state: "unknown", changes: [] }, trust: { state: "unknown", changes: [] },
  });
  if (roleAlias !== host.roleAlias) return unresolved("role_mismatch");
  const baseline = host.revisions.filter(r => r.id === approvedRevision);
  const current = host.revisions.filter(r => r.id === host.currentRevision);
  if (baseline.length > 1 || current.length > 1) return unresolved("revision_conflict");
  const a = baseline[0], b = current[0];
  if (!a || !b) return unresolved("revision_missing");
  if (a.at > b.at) return unresolved("invalid_chronology");
  const permissions = compare(a.permissions, b.permissions), trust = compare(a.trust, b.trust);
  const intervening = host.revisions.filter(r => a.at < r.at && r.at < b.at)
    .sort((x, y) => x.at - y.at || (x.id < y.id ? -1 : x.id > y.id ? 1 : 0));
  return {
    comparison: "matched", currentRevision: b.id, permissions, trust,
    approval: {
      current: { id: b.id, permissions: disposition(permissions), trust: disposition(trust) },
      intervening: [...new Set(intervening.map(r => r.id))].map(id => {
        const versions = host.revisions.filter(r => r.id === id);
        if (versions.length !== 1) return { id, permissions: "conflict", trust: "conflict" };
        return { id, permissions: disposition(compare(a.permissions, versions[0]!.permissions)),
          trust: disposition(compare(a.trust, versions[0]!.trust)) };
      }),
    },
  };
}
