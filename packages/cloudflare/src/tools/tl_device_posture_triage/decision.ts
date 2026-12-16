import { z } from "zod";

const alias = z.string().min(1).max(24).regex(/^[A-Za-z0-9_-]+$/);
const time = z.int().min(0).max(4_102_444_799);
const coverage = z.enum(["complete", "partial"]);

export const description = "Which devices regressed on the same rule version? Balances regressions against recoveries per version using the latest two distinct times through cutoff, with inclusive age limits. No compliance inference.";
export const input = z.strictObject({
  group: alias.describe("Device group alias"), rule: alias.describe("Rule alias"),
  maxAgeSeconds: z.int().min(1).max(31_536_000).describe("Maximum age of each evaluation in seconds"),
});
const reading = z.strictObject({ at: time, version: alias, passed: z.boolean().nullable() });
const run = z.strictObject({ since: time, count: z.int().positive().max(4_102_444_800), lastPassAt: time.nullable() });
// Prefix covers only evaluations older than the retained pair. A pass is a zero-length run.
export const posturePrefix = z.strictObject({
  device: alias, rule: alias, version: alias, at: time, since: time.nullable(),
  count: z.int().min(0).max(4_102_444_800), lastPassAt: time.nullable(),
}).refine(p => p.since === null ? p.count === 0 && p.lastPassAt === p.at
  : p.count > 0 && p.count <= p.at - p.since + 1 && (p.count === 1) === (p.since === p.at) &&
    (p.lastPassAt === null || p.lastPassAt < p.since), "Invalid posture prefix");

type Prefix = z.infer<typeof posturePrefix>;
export function advancePosture(device: string, rule: string, rows: z.infer<typeof reading>[], previous?: Prefix) {
  let state = previous;
  for (const at of [...new Set(rows.map(r => r.at))].sort((a,b) => a-b)) {
    const matches = rows.filter(r => r.at === at);
    const { version, passed } = matches[0]!;
    if (passed === null || matches.some(r => r.passed !== passed || r.version !== version)) {
      state = undefined;
      continue;
    }
    if (state?.version !== version) state = undefined;
    state = { device, rule, version, at, since: passed ? null : state?.since ?? at,
      count: passed ? 0 : (state?.count ?? 0) + 1, lastPassAt: passed ? at : state?.lastPassAt ?? null };
  }
  return state;
}

export const source = z.strictObject({
  group: alias, through: time.describe("Inclusive export cutoff in Unix seconds"),
  devices: z.array(alias).max(32), rosterCoverage: coverage,
  evaluations: z.strictObject({
    coverage, prefixes: z.array(posturePrefix).max(32).optional(), rows: z.array(reading.extend({ device: alias, rule: alias })).max(256),
  }),
}).refine(d => new Set(d.devices).size === d.devices.length &&
  (d.evaluations.prefixes ?? []).every((p,i,all) =>
    all.findIndex(q => q.rule === p.rule && q.device === p.device) === i &&
    d.evaluations.rows.some(r => r.rule === p.rule && r.device === p.device) &&
    d.evaluations.rows.every(r => r.rule !== p.rule || r.device !== p.device || r.at > p.at)) &&
  d.evaluations.rows.every(r => d.devices.includes(r.device) && r.at <= d.through), "Invalid evaluation scope");
const classification = z.enum(["regression", "persistent_failure", "recovered", "stable_pass", "version_changed",
  "expired", "previous_expired", "missing", "single", "conflict", "unknown", "partial_history"]);
const deviceResult = z.strictObject({
  device: alias, status: classification, latest: reading.nullable(), previous: reading.nullable(),
  conflictTimes: z.array(time).max(2), failureRun: run.optional(),
});
const devicesCount = z.int().min(0).max(32);
const balance = z.strictObject({
  version: alias, paired: devicesCount.positive(), regressions: devicesCount, recoveries: devicesCount,
  failuresBefore: devicesCount, failuresAfter: devicesCount, change: z.int().min(-32).max(32),
});
export const answer = z.strictObject({
  decision: z.enum(["regressions_observed", "no_regressions_observed", "inconclusive"]),
  pairedChange: z.strictObject({ unpaired: devicesCount, versions: z.array(balance).max(32) }).optional(),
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
    const result = { device, status, latest, previous, conflictTimes };
    if (status !== "regression" && status !== "persistent_failure") return result;
    const prefix = evaluations.prefixes?.find(p => p.rule === rule && p.device === device);
    const { since, count, lastPassAt } = advancePosture(device, rule, rows, prefix)!;
    return { ...result, failureRun: { since: since!, count, lastPassAt } };
  });
  const paired = results.filter(r => ["stable_pass", "recovered", "persistent_failure", "regression"].includes(r.status));
  const unpaired = results.length - paired.length;
  const versions = [...new Set(paired.map(r => r.latest!.version))].sort().map(version => {
    const group = paired.filter(r => r.latest!.version === version);
    const regressions = group.filter(r => r.status === "regression").length;
    const recoveries = group.filter(r => r.status === "recovered").length;
    const persistent = group.filter(r => r.status === "persistent_failure").length;
    return { version, paired: group.length, regressions, recoveries,
      failuresBefore: persistent + recoveries, failuresAfter: persistent + regressions, change: regressions - recoveries };
  });
  const unresolved = rosterCoverage === "partial" || !results.length || unpaired > 0;
  return { decision: results.some(r => r.status === "regression") ? "regressions_observed"
    : unresolved ? "inconclusive" : "no_regressions_observed",
    through, rosterCoverage, historyCoverage: evaluations.coverage, pairedChange: { unpaired, versions }, devices: results };
}
