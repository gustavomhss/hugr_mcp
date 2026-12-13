import { z } from "zod";

const alias = z.string().min(1).max(24).regex(/^[A-Za-z0-9_-]+$/);
const time = z.int().min(0).max(4_102_444_799);
const coverage = z.enum(["complete", "partial"]);

export const description = "Which devices regressed on the same rule version? Compares the latest two distinct evaluation times through the host cutoff, with inclusive age limits. No compliance inference.";
export const input = z.strictObject({
  group: alias.describe("Device group alias"), rule: alias.describe("Rule alias"),
  maxAgeSeconds: z.int().min(1).max(31_536_000).describe("Maximum age of each evaluation in seconds"),
});
const reading = z.strictObject({ at: time, version: alias, passed: z.boolean().nullable() });
export const source = z.strictObject({
  group: alias, through: time.describe("Inclusive export cutoff in Unix seconds"),
  devices: z.array(alias).max(32), rosterCoverage: coverage,
  evaluations: z.strictObject({
    coverage, rows: z.array(reading.extend({ device: alias, rule: alias })).max(256),
  }),
}).refine(d => new Set(d.devices).size === d.devices.length &&
  d.evaluations.rows.every(r => d.devices.includes(r.device) && r.at <= d.through), "Invalid evaluation scope");
const classification = z.enum(["regression", "persistent_failure", "recovered", "stable_pass", "version_changed",
  "expired", "previous_expired", "missing", "single", "conflict", "unknown", "partial_history"]);
const deviceResult = z.strictObject({
  device: alias, status: classification, latest: reading.nullable(), previous: reading.nullable(),
  conflictTimes: z.array(time).max(2),
});
export const answer = z.strictObject({
  decision: z.enum(["regressions_observed", "no_regressions_observed", "inconclusive"]),
  through: time, rosterCoverage: coverage, historyCoverage: coverage, devices: z.array(deviceResult).max(32),
});

export function analyze(query: z.infer<typeof input>, data: z.infer<typeof source>): z.infer<typeof answer> {
  const { group, rule, maxAgeSeconds } = input.parse(query);
  const { through, devices, evaluations, rosterCoverage, ...scope } = source.parse(data);
  if (group !== scope.group) throw Error("Group outside export");
  const results = [...devices].sort().map(device => {
    const rows = evaluations.rows.filter(r => r.device === device && r.rule === rule);
    const times = [...new Set(rows.map(r => r.at))].sort((a, b) => b - a).slice(0, 2);
    const conflictTimes: number[] = [];
    const [latest = null, previous = null] = times.map(at => {
      const matches = rows.filter(r => r.at === at);
      const { version, passed } = matches[0]!;
      if (matches.some(r => r.version !== version || r.passed !== passed)) {
        conflictTimes.push(at);
        return null;
      }
      return { at, version, passed };
    });
    const status: z.infer<typeof classification> = conflictTimes.length ? "conflict"
      : evaluations.coverage === "partial" ? "partial_history" : !latest ? "missing"
      : through - latest.at > maxAgeSeconds ? "expired"
      : !previous ? "single" : previous.version !== latest.version ? "version_changed"
      : through - previous.at > maxAgeSeconds ? "previous_expired"
      : latest.passed === null || previous.passed === null ? "unknown"
      : latest.passed ? previous.passed ? "stable_pass" : "recovered"
      : previous.passed ? "regression" : "persistent_failure";
    return { device, status, latest, previous, conflictTimes };
  });
  const unresolved = rosterCoverage === "partial" || !results.length ||
    results.some(r => !["stable_pass", "recovered", "persistent_failure", "regression"].includes(r.status));
  return { decision: results.some(r => r.status === "regression") ? "regressions_observed"
    : unresolved ? "inconclusive" : "no_regressions_observed",
    through, rosterCoverage, historyCoverage: evaluations.coverage, devices: results };
}
