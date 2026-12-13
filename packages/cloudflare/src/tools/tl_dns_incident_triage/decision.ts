import { z } from "zod";

const alias = z.string().min(1).max(24).regex(/^[A-Za-z0-9_-]+$/);
const coverage = z.enum(["complete", "partial"]);

export const description = "Which planned DNS targets are missing, extra or uncertain by owner and type? Compares canonical aliases for planned keys only, not live resolution.";
export const input = z.strictObject({
  zone: alias.describe("Zone alias"), plan: alias.describe("Approved migration plan alias"),
});
const key = z.strictObject({ owner: alias, type: z.enum(["A", "AAAA", "CNAME"]) });
const desired = key.extend({ target: alias });
const observed = key.extend({ id: alias, target: alias.nullable() });
export const source = z.strictObject({
  zone: alias, plan: alias,
  desired: z.array(desired).min(1).max(24).describe("Complete desired sets for selected keys. Use case-insensitive owner and target aliases in both collections."),
  records: z.strictObject({ coverage, rows: z.array(observed).max(48) }),
});
const values = z.array(alias).max(48);
const result = key.extend({
  matched: values, missing: values, extra: values, uncertain: values, unresolvedRecords: values,
});
export const answer = z.strictObject({
  decision: z.enum(["difference", "matches", "inconclusive"]), coverage,
  sets: z.array(result).max(24),
});

function normalize<T extends z.infer<typeof key> & { target: string | null }>(row: T) {
  return { ...row, owner: row.owner.toLowerCase(), target: row.target?.toLowerCase() ?? null };
}
const group = (r: z.infer<typeof key>) => r.owner + "/" + r.type;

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
    const absent = wanted.filter(v => !actual.has(v));
    const complete = d.records.coverage === "complete" && !unresolvedRecords.length;
    return {
      owner, type, matched: wanted.filter(v => actual.has(v)), missing: complete ? absent : [],
      extra: [...actual].filter(v => !wanted.includes(v)).sort(), uncertain: complete ? [] : absent, unresolvedRecords,
    };
  });
  return { decision: sets.some(s => s.extra.length || s.missing.length) ? "difference"
    : d.records.coverage === "partial" || sets.some(s => s.unresolvedRecords.length) ? "inconclusive"
    : "matches", coverage: d.records.coverage, sets };
}
