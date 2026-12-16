import { z } from "zod";

export const description = "Does a Worker version declare the approved D1 and KV destinations for its environment? Finds target swaps and bindings collapsed onto a shared destination. Checks identity separately, without asserting runtime health.";
const id = z.string().min(1).max(32).regex(/^[A-Za-z0-9_-]+$/);
const kind = z.enum(["d1", "kv"]);
const target = z.strictObject({ kind, id });
const binding = z.strictObject({ name: id, target: target.nullable().describe("Null means unresolved reference") });
export const input = z.strictObject({
  worker: id.describe("Worker alias"), version: id.describe("Candidate version alias"),
  environment: id.describe("Intended environment alias"),
});
export const source = z.strictObject({
  account: id, worker: id, version: id, environment: id,
  manifestComplete: z.boolean(), approvalsComplete: z.boolean(), lookupsComplete: z.boolean(),
  manifest: z.array(binding).max(16),
  approvals: z.array(binding).max(16).describe("Approved bindings for this Worker and environment"),
  lookups: z.array(z.strictObject({
    requested: target, outcome: z.enum(["found", "absent", "unknown"]), returned: target.nullable(),
  })).max(32),
}).refine(s => s.lookups.every(r => (r.outcome === "found") === (r.returned !== null)), "Only found lookups have a returned identity");

const finding = z.strictObject({
  name: id, expected: target.nullable(), declared: target.nullable(), observed: target.nullable(),
  mapping: z.enum(["matches", "divergent", "undeclared", "unapproved", "conflict", "unknown"]),
  identity: z.enum(["verified", "absent", "mismatch", "conflict", "unknown"]),
});
export const answer = z.strictObject({
  decision: z.enum(["scope_mismatch", "empty", "verified", "discrepancy", "inconclusive"]),
  targetReuse: z.strictObject({
    // A cycle requires unique approval ownership. A collapse needs only two
    // explicit, distinct approvals and one common declaration.
    cycles: z.array(z.array(id).min(2).max(16)).max(8),
    collapsed: z.array(z.strictObject({ declared: target, names: z.array(id).min(2).max(16) })).max(8),
    unresolvedBindings: z.array(id).max(32),
    fullyMapped: z.boolean(),
  }).optional(),
  complete: z.boolean(), bindings: z.array(finding).max(32),
});

type Target = z.infer<typeof target>;
const key = (t: Target | null) => t ? t.kind + "/" + t.id : "";
function select(rows: z.infer<typeof binding>[], name: string) {
  const matches = rows.filter(r => r.name === name);
  const conflict = new Set(matches.map(r => key(r.target))).size > 1;
  return { conflict, present: matches.length > 0, value: conflict ? null : matches[0]?.target ?? null };
}

function targetReuse(bindings: z.infer<typeof finding>[], d: z.infer<typeof source>) {
  const known = bindings.filter(b => b.expected && b.declared);
  const unresolvedBindings = bindings.filter(b => b.mapping === "conflict" || b.mapping === "unknown").map(b => b.name);
  const fullyMapped = d.approvalsComplete && d.manifestComplete && !unresolvedBindings.length;
  const collapsed = [];
  for (const declared of new Map(known.map(b => [key(b.declared), b.declared!])).values()) {
    const rows = known.filter(b => key(b.declared) === key(declared));
    if (new Set(rows.map(b => key(b.expected))).size > 1)
      collapsed.push({ declared, names: rows.map(b => b.name) });
  }
  const cycles: string[][] = [];
  if (fullyMapped) {
    const next = new Map<string, string>();
    for (const b of known) {
      const owners = bindings.filter(r => key(r.expected) === key(b.declared));
      if (owners.length === 1 && owners[0]!.name !== b.name) next.set(b.name, owners[0]!.name);
    }
    // Emit a closed chain once, starting at its lexicographically first name.
    for (const start of next.keys()) {
      const chain = [start];
      let name = next.get(start);
      while (name && name > start && !chain.includes(name)) {
        chain.push(name);
        name = next.get(name);
      }
      if (name === start) cycles.push(chain);
    }
  }
  return { fullyMapped, cycles, collapsed, unresolvedBindings };
}

export function analyze(q: z.infer<typeof input>, d: z.infer<typeof source>): z.infer<typeof answer> {
  if (q.worker !== d.worker || q.environment !== d.environment || q.version !== d.version)
    return { decision: "scope_mismatch", complete: false, bindings: [] };
  const names = [...new Set([...d.manifest, ...d.approvals].map(r => r.name))].sort();
  const bindings = names.map((name): z.infer<typeof finding> => {
    const a = select(d.approvals, name), m = select(d.manifest, name);
    const lookups = d.lookups.filter(r => key(r.requested) === key(m.value));
    const conflict = new Set(lookups.map(r => r.outcome + "/" + key(r.returned))).size > 1;
    const observed = conflict ? null : lookups[0]?.returned ?? null;
    return {
      name, expected: a.value, declared: m.value, observed,
      mapping: a.conflict || m.conflict ? "conflict"
        : !a.present && d.approvalsComplete ? "unapproved"
        : !m.present && d.manifestComplete ? "undeclared"
        : !m.value || !a.value ? "unknown" : key(a.value) === key(m.value) ? "matches" : "divergent",
      identity: conflict ? "conflict" : observed ? key(observed) === key(m.value) ? "verified" : "mismatch"
        : lookups[0]?.outcome === "absent" ? "absent" : "unknown",
    };
  });
  const discrepancy = bindings.some(r => ["divergent", "undeclared", "unapproved"].includes(r.mapping)
    || ["absent", "mismatch"].includes(r.identity));
  const complete = d.manifestComplete && d.approvalsComplete && d.lookupsComplete &&
    bindings.every(r => !["unknown", "conflict"].includes(r.mapping) && !["unknown", "conflict"].includes(r.identity));
  return { decision: discrepancy ? "discrepancy" : !complete ? "inconclusive" : names.length ? "verified" : "empty", complete, bindings, targetReuse: targetReuse(bindings, d) };
}
