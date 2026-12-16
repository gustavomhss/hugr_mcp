import { z } from "zod";

const alias = z.string().min(1).max(24).regex(/^[A-Za-z][A-Za-z0-9_-]*$/);
const time = z.number().int().min(0).max(4_102_444_799);
const coverage = z.enum(["complete", "partial", "unavailable"]);

export const description = "Which scheduled rotations lack a matching completion after their deadline? Local cycle metadata only. No secret values or compliance conclusion.";
export const input = z.strictObject({
  asOf: time.describe("Inclusive history cutoff in Unix seconds. A deadline passes strictly after its timestamp."),
});
const link = { item: alias, cycle: alias };
const cycle = z.strictObject({ ...link, startsAt: time, dueAt: time, history: coverage.optional() })
  .refine(r => r.startsAt <= r.dueAt, "Reversed cycle");
const completion = z.strictObject({ ...link, id: alias, completedAt: time });
export const source = z.strictObject({
  account: alias, calendar: coverage,
  cycles: z.array(cycle).max(48),
  history: z.strictObject({
    coverage, from: time, through: time, records: z.array(completion).max(96),
  }).refine(h => h.from <= h.through && h.records.every(r => r.completedAt >= h.from && r.completedAt <= h.through),
    "Completion history outside coverage"),
}).refine(({ cycles, history }) => cycles.every(c => c.history === undefined) ||
  (cycles.every(c => c.history !== undefined) &&
    history.coverage === (cycles.every(c => c.history === "complete") ? "complete" :
      cycles.every(c => c.history === "unavailable") ? "unavailable" : "partial")),
  "Cycle coverage inconsistent with batch");
const result = z.strictObject({
  ...link, history: coverage.optional(), dueAt: time.nullable(), firstCompletionAt: time.nullable(),
  deadlineOffsetSeconds: z.int().min(-4_102_444_799).max(4_102_444_799).optional()
    .describe("First completion minus deadline, or cutoff minus deadline for an outstanding cycle"),
  laterCompletedCycle: alias.optional()
    .describe("Earliest later deadline for this item with a confirmed completion while this cycle remains overdue"),
  state: z.enum(["on_time", "late", "overdue_missing", "open", "insufficient", "conflict"]),
});
export const answer = z.strictObject({
  account: alias, calendar: coverage, history: coverage,
  unmatchedIds: z.array(alias).max(96), conflictingIds: z.array(alias).max(96),
  cycles: z.array(result).max(48),
});
const key = (r: { item: string; cycle: string }) => r.item + ":" + r.cycle;

export function analyze(query: z.infer<typeof input>, data: z.infer<typeof source>): z.infer<typeof answer> {
  const { asOf } = query;
  const { account, calendar, history } = data;
  const active = data.cycles.filter(r => r.startsAt <= asOf);
  const keys = new Set(active.map(key));
  const records = history.records.filter(r => r.completedAt <= asOf);
  const conflicts = new Set<string>();
  const unmatched = new Set<string>();
  for (const r of records) {
    if (!keys.has(key(r))) unmatched.add(r.id);
    if (records.some(other => other.id === r.id &&
      (key(other) !== key(r) || other.completedAt !== r.completedAt))) conflicts.add(r.id);
  }
  const cycles = [...keys].sort().map<z.infer<typeof result>>(id => {
    const versions = data.cycles.filter(c => key(c) === id);
    const { item, cycle, startsAt, dueAt } = versions[0]!;
    const cycleHistory = versions[0]!.history;
    const row = { item, cycle, dueAt, firstCompletionAt: null,
      ...(cycleHistory ? { history: cycleHistory } : {}) };
    if (versions.some(c => c.history !== cycleHistory))
      return { item, cycle, dueAt: null, firstCompletionAt: null, state: "conflict" };
    if (versions.some(c => c.startsAt !== startsAt || c.dueAt !== dueAt))
      return { ...row, dueAt: null, state: "conflict" };
    const matches = records.filter(r => key(r) === id);
    if (matches.some(r => conflicts.has(r.id) || r.completedAt < startsAt))
      return { ...row, state: "conflict" };
    if (calendar !== "complete" || (cycleHistory ?? history.coverage) !== "complete" ||
        history.from > startsAt || history.through < asOf)
      return { ...row, state: "insufficient" };
    if (!matches.length) return { ...row, state: dueAt < asOf ? "overdue_missing" : "open" };
    const firstCompletionAt = Math.min(...matches.map(r => r.completedAt));
    return { ...row, firstCompletionAt, state: firstCompletionAt <= dueAt ? "on_time" : "late" };
  });
  // Group only by item and use the deadline order, independent of cycle
  // naming. A completion on a later schedule never clears an older cycle.
  const completed = cycles.filter(c => c.firstCompletionAt !== null).sort((a, b) => a.dueAt! - b.dueAt!);
  for (const c of cycles) {
    if (c.dueAt === null || c.state === "conflict" || c.state === "insufficient") continue;
    c.deadlineOffsetSeconds = (c.firstCompletionAt ?? asOf) - c.dueAt;
    if (c.state === "overdue_missing") {
      const later = completed.find(other => other.item === c.item && other.dueAt! > c.dueAt!);
      if (later) c.laterCompletedCycle = later.cycle;
    }
  }
  return { account, calendar, history: history.coverage, cycles,
    unmatchedIds: [...unmatched].sort(), conflictingIds: [...conflicts].sort() };
}
