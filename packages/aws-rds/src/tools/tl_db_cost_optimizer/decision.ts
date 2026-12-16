import { z } from "zod";

const alias = z.string().min(1).max(24).regex(/^[A-Za-z][A-Za-z0-9_-]*$/);
const time = z.number().int().min(0).max(4_102_444_799);
const coverage = z.enum(["complete", "partial", "unavailable"]);

export const description = "Which flagged databases have the largest individually attributable spend? Compares exact-period local charges and CPU means. Shared charges remain separate. No savings estimate.";
const ordered = (r: {start: number; end: number}) => r.start < r.end;
export const input = z.strictObject({
  start: time.describe("Inclusive billing period start in Unix seconds"),
  end: time.describe("Exclusive billing period end in Unix seconds"),
}).refine(ordered, "Invalid billing period");
const currency = z.string().length(3).regex(/^[A-Z]{3}$/);
const cpu = z.number().int().min(0).max(10000);
const instance = z.strictObject({
  id: alias, storage: z.string().max(16).regex(/^[a-z0-9-]+$/).nullable(),
  family: z.string().max(12).regex(/^[a-z][a-z0-9]*$/).nullable(),
});
const charge = z.strictObject({
  id: alias, members: z.array(alias).max(16).describe("All database aliases on the line, empty if unattributed"),
  minor: z.number().int().min(0).max(1_000_000_000_000),
}).refine(r => new Set(r.members).size === r.members.length, "Repeated line member");
export const source = z.strictObject({
  account: alias, currency, start: time, end: time,
  inventory: coverage, billing: coverage, usage: coverage,
  completeCpuIds: z.array(alias).max(16).optional()
    .describe("Complete instance series inside a partial usage export"),
  instances: z.array(instance).max(16).describe("Selected configurations at period end, family such as r4"),
  charges: z.array(charge).max(64).describe("Distinct positive or zero charges in minor units for this exact period"),
  cpu: z.array(z.strictObject({ id: alias, meanBps: cpu })).max(32)
    .describe("Per-instance CPU utilization mean in basis points over the same period"),
}).refine(ordered, "Invalid source period")
  .refine(d => !d.completeCpuIds || (d.usage === "partial" &&
    new Set(d.completeCpuIds).size === d.completeCpuIds.length &&
    d.completeCpuIds.every(id => d.instances.some(i => i.id === id) && d.cpu.some(r => r.id === id))),
  "Invalid CPU coverage");
const amount = z.number().int().min(0).max(64_000_000_000_000);
const row = z.strictObject({
  id: alias, flags: z.array(z.enum(["gp2", "older_family"])).max(2),
  directMinor: amount.nullable(), meanCpuBps: cpu.nullable(),
  cpuState: z.enum(["observed", "missing", "partial", "conflict"]),
  rank: z.number().int().min(1).max(16).nullable(),
  state: z.enum(["ranked", "no_flag", "configuration_unknown", "configuration_conflict",
    "incomplete", "no_charge", "shared"]),
});
export const answer = z.strictObject({
  account: alias, currency, periodMatches: z.boolean(), inventory: coverage, billing: coverage,
  sharedMinor: amount.nullable(), unattributedMinor: amount.nullable(),
  sharedIds: z.array(alias).max(64), conflictIds: z.array(alias).max(64),
  instances: z.array(row).max(16),
  allocationSensitivity: z.strictObject({
    ranges: z.array(z.strictObject({ id: alias, minMinor: amount, maxMinor: amount })).min(1).max(16),
    soleLeader: alias.nullable(),
  }).optional().describe("Flagged spend bounds under all splits among named members and any strictly largest instance under every split"),
});

export function analyze(query: z.infer<typeof input>, data: z.infer<typeof source>): z.infer<typeof answer> {
  const { account, inventory, currency, billing } = data;
  const base = { account, inventory, currency, billing };
  if (query.start !== data.start || query.end !== data.end)
    return { ...base, periodMatches: false, sharedMinor: null, unattributedMinor: null,
      sharedIds: [], conflictIds: [], instances: [] };
  const ids = [...new Set(data.instances.map(r => r.id))].sort();
  const conflictIds: string[] = [];
  const lines: z.infer<typeof charge>[] = [];
  for (const id of [...new Set(data.charges.map(r => r.id))].sort()) {
    const versions = data.charges.filter(r => r.id === id);
    const line = versions[0]!;
    if (versions.some(r => r.minor !== line.minor || r.members.length !== line.members.length ||
        r.members.some(m => !line.members.includes(m)))) conflictIds.push(id);
    else lines.push(line);
  }
  const shared = lines.filter(l => l.members.length > 1);
  const unknown = lines.filter(l => !l.members.length || l.members.some(m => !ids.includes(m)));
  const sum = (rows: typeof lines) => rows.reduce((n,l) => n + l.minor, 0);
  const complete = !conflictIds.length && billing === "complete";
  const instances = ids.map<z.infer<typeof row>>(id => {
    const config = data.instances.find(r => r.id === id)!;
    const conflict = data.instances.some(r => r.id === id &&
      (r.storage !== config.storage || r.family !== config.family));
    const flags: z.infer<typeof row>["flags"] = [];
    if (!conflict && config.storage === "gp2") flags.push("gp2");
    if (!conflict && ["m4", "r4", "t2"].includes(config.family ?? "")) flags.push("older_family");
    const means = [...new Set(data.cpu.filter(r => r.id === id).map(r => r.meanBps))];
    const covered = data.usage === "complete" || data.completeCpuIds?.includes(id);
    const cpuState = means.length > 1 ? "conflict" : !covered ? "partial"
      : means.length ? "observed" : "missing";
    const direct = lines.filter(l => l.members.length === 1 && l.members[0] === id);
    const state = conflict ? "configuration_conflict" : !config.storage || !config.family ? "configuration_unknown"
      : !flags.length ? "no_flag" : !complete || inventory !== "complete" || unknown.length ? "incomplete"
      : shared.some(l => l.members.includes(id)) ? "shared" : !direct.length ? "no_charge" : "ranked";
    return { id, flags, cpuState, meanCpuBps: cpuState === "observed" ? means[0]! : null,
      directMinor: complete && direct.length ? sum(direct) : null, state, rank: null };
  });
  const ranked = instances.filter(i => i.state === "ranked");
  for (const item of ranked)
    item.rank = 1 + ranked.filter(other => other.directMinor! > item.directMinor!).length;
  // A single line can go entirely to any one member. These are independent
  // extremes, never totals to add together or an actual allocation.
  const comparable = complete && inventory === "complete" && !unknown.length &&
    instances.every(i => i.state === "ranked" || i.state === "shared" || i.state === "no_flag");
  const ranges = comparable ? instances.filter(i => i.flags.length).map(i => {
    const minMinor = i.directMinor ?? 0;
    return { id: i.id, minMinor, maxMinor: minMinor + sum(shared.filter(l => l.members.includes(i.id))) };
  }) : [];
  const soleLeader = ranges.find(r => ranges.every(other => r.id === other.id || r.minMinor > other.maxMinor));
  return { ...base, periodMatches: true,
    ...(ranges.length ? { allocationSensitivity: { ranges, soleLeader: soleLeader?.id ?? null } } : {}),
    sharedMinor: complete ? sum(shared) : null,
    unattributedMinor: complete ? sum(unknown.filter(l => l.members.length <= 1)) : null,
    sharedIds: shared.map(l => l.id), conflictIds, instances };
}
