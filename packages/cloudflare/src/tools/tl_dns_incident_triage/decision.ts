import { z } from "zod";

const alias = z.string().min(1).max(24).regex(/^[A-Za-z0-9_-]+$/);
const coverage = z.enum(["complete", "partial"]);

export const description = "Which planned DNS targets are missing, extra or uncertain by owner and type? Bounds total missing targets across planned keys even when individual gaps are uncertain. No live resolution.";
export const input = z.strictObject({
  zone: alias.describe("Zone alias"), plan: alias.describe("Approved migration plan alias"),
});
const key = z.strictObject({ owner: alias, type: z.enum(["A", "AAAA", "CNAME"]) });
const desired = key.extend({ target: alias, proxied: z.boolean().optional() });
const observed = key.extend({ id: alias, target: alias.nullable(), proxied: z.boolean().nullish() });
export const source = z.strictObject({
  zone: alias, plan: alias,
  desired: z.array(desired).min(1).max(24).describe("Complete desired sets for selected keys. Use case-insensitive owner and target aliases in both collections."),
  records: z.strictObject({ coverage, rows: z.array(observed).max(48) }),
});
const values = z.array(alias).max(48);
const result = key.extend({
  proxy: z.array(z.strictObject({ target: alias, expected: z.boolean(), observed: z.boolean().nullable(),
    state: z.enum(["matches", "difference", "unknown"]) })).max(24).optional(),
  matched: values, missing: values, extra: values, uncertain: values, unresolvedRecords: values,
});
export const answer = z.strictObject({
  decision: z.enum(["difference", "matches", "inconclusive"]), coverage,
  targetGap: z.strictObject({
    verdict: z.enum(["missing_proven", "all_observed", "uncertain"]),
    minimumMissing: z.int().min(0).max(24), maximumMissing: z.int().min(0).max(24),
  }).optional(),
  sets: z.array(result).max(24),
});

function normalize<T extends z.infer<typeof key> & { target: string | null }>(row: T) {
  return { ...row, owner: row.owner.toLowerCase(), target: row.target?.toLowerCase() ?? null };
}
const group = (r: z.infer<typeof key>) => r.owner + "/" + r.type;

// Each unresolved ID can account for at most one distinct planned target, even if
// conflicting copies place it in multiple sets. Find a maximum one-to-one assignment.
function targetGap(sets: z.infer<typeof result>[], complete: boolean) {
  const gaps = sets.flatMap(s => [...s.missing, ...s.uncertain].map(() => s.unresolvedRecords));
  const assigned = new Map<string, number>();
  function assign(gap: number, seen: Set<string>): boolean {
    for (const id of gaps[gap]!) {
      if (seen.has(id)) continue;
      seen.add(id);
      const prior = assigned.get(id);
      if (prior === undefined || assign(prior, seen)) {
        assigned.set(id, gap);
        return true;
      }
    }
    return false;
  }
  if (complete) gaps.forEach((_, i) => assign(i, new Set()));
  const minimumMissing = complete ? gaps.length - assigned.size : 0;
  const maximumMissing = gaps.length;
  const verdict = minimumMissing ? "missing_proven" : maximumMissing ? "uncertain" : "all_observed";
  return { minimumMissing, maximumMissing, verdict } as const;
}

export function analyze(query: z.infer<typeof input>, data: z.infer<typeof source>): z.infer<typeof answer> {
  const { zone, plan } = input.parse(query);
  const d = source.parse(data);
  if (d.zone !== zone || d.plan !== plan) throw Error("Plan or zone outside export");
  const expected = d.desired.map(normalize);
  const observations = d.records.rows.map(normalize);
  const keys = [...new Set(expected.map(group))].sort();
  const sets = keys.map(k => {
    const rows = expected.filter(r => group(r) === k);
    const { owner, type } = rows[0]!;
    const wanted = [...new Set(rows.map(r => r.target!))].sort();
    const ids = new Set(observations.filter(r => group(r) === k).map(r => r.id));
    const actual = new Set<string>(), unresolvedRecords: string[] = [];
    for (const id of [...ids].sort()) {
      const versions = observations.filter(r => r.id === id);
      const value = versions[0]!.target;
      if (value === null || versions.some(r => group(r) !== k || r.target !== value)) unresolvedRecords.push(id);
      else actual.add(value);
    }
    const proxy = wanted.flatMap(target => {
      const flags = new Set(rows.filter(r => r.target === target && r.proxied !== undefined).map(r => r.proxied!));
      if (flags.size > 1) throw Error("Conflicting proxy requirements");
      if (!flags.size || !actual.has(target)) return [];
      const expected = [...flags][0]!;
      const observedFlags = new Set(observations.filter(r => group(r) === k &&
        r.target === target && !unresolvedRecords.includes(r.id)).map(r => r.proxied ?? null));
      const observed = observedFlags.size === 1 ? [...observedFlags][0]! : null;
      const state: "unknown" | "matches" | "difference" = observed === null ? "unknown"
        : observed === expected ? "matches" : "difference";
      return [{ target, expected, observed, state }];
    });
    const absent = wanted.filter(v => !actual.has(v));
    const complete = d.records.coverage === "complete" && !unresolvedRecords.length;
    return {
      owner, type, ...(proxy.length ? { proxy } : {}), matched: wanted.filter(v => actual.has(v)), missing: complete ? absent : [],
      extra: [...actual].filter(v => !wanted.includes(v)).sort(), uncertain: complete ? [] : absent, unresolvedRecords,
    };
  });
  return { decision: sets.some(s => s.extra.length || s.missing.length || s.proxy?.some(p => p.state === "difference")) ? "difference"
    : d.records.coverage === "partial" || sets.some(s => s.unresolvedRecords.length || s.proxy?.some(p => p.state === "unknown")) ? "inconclusive"
    : "matches", coverage: d.records.coverage, targetGap: targetGap(sets, d.records.coverage === "complete"), sets };
}
