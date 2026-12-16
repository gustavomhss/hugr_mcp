import { z } from "zod";

export const description = "Which distinct requirements enter the workload at each capability deadline? In current_due mode changes are unconfirmed. Two dated observations enable comparison. Deadlines belong to capabilities. Missing observations cannot prove resolution.";

const id = z.string().min(1).max(20).regex(/^[A-Za-z0-9_-]+$/);
const time = z.number().int().min(0).max(4_102_444_799);
const coverage = z.enum(["complete", "partial", "unavailable"]);
export const input = z.strictObject({ account: id.describe("Account alias for both exports") });
const capability = z.strictObject({
  capability: id, coverage, requirements: z.array(id).max(5),
  deadline: time.nullable().describe("Capability deadline in Unix seconds, null if unknown"),
});
const capture = z.strictObject({
  account: id, at: time, coverage, rows: z.array(capability).max(6),
});
export const source = z.union([
  z.strictObject({ captures: z.array(capture).length(2) }),
  z.strictObject({ mode: z.literal("current_due"), captures: z.array(capture).length(1) }),
]);
const link = z.strictObject({
  capability: id, previousDeadline: time.nullable(), currentDeadline: time.nullable(),
  change: z.enum(["new", "no_longer_listed", "earlier", "later", "unchanged", "unconfirmed"]),
});
const group = z.strictObject({
  requirement: id, earliestObservedDeadline: time.nullable(), links: z.array(link).max(12),
});
export const answer = z.strictObject({
  mode: z.literal("current_due").optional(),
  status: z.enum(["complete", "partial", "scope_mismatch", "same_time"]),
  baselineAt: time.nullable(), currentAt: time.nullable(),
  missingBaseline: z.array(id).max(6).optional(), missingCurrent: z.array(id).max(6).optional(),
  workload: z.strictObject({
    byDeadline: z.array(z.strictObject({
      deadline: time, secondsFromCapture: z.int().min(-4102444799).max(4102444799),
      capabilities: z.array(id).max(6), additionalRequirements: z.array(id).max(30),
      cumulativeDistinct: z.int().min(1).max(30), reusedLinks: z.int().min(0).max(30),
    })).max(6),
    undatedOnly: z.array(id).max(30), undatedCapabilities: z.array(id).max(6),
    incompleteCapabilities: z.array(id).max(12), completeCurrentLists: z.boolean(),
  }).optional(),
  conflicts: z.array(id).max(12), requirements: z.array(group).max(60),
});

type Capture = z.infer<typeof capture>;
type Row = z.infer<typeof capability>;
type Group = z.infer<typeof group>;

function index(snapshot: Capture, conflicts: Set<string>) {
  const rows = new Map<string, Row>();
  const inconsistent = new Set<string>();
  for (const row of snapshot.rows) {
    const key = row.capability;
    const previous = rows.get(key);
    const requirements = [...new Set(row.requirements)].sort();
    if ((row.coverage === "unavailable" && requirements.length) ||
      (previous && (previous.coverage !== row.coverage || previous.deadline !== row.deadline ||
        previous.requirements.join(",") !== requirements.join(",")))) {
      inconsistent.add(key);
      conflicts.add(key);
    }
    rows.set(key, { ...row, requirements });
  }
  return (key: string) => snapshot.coverage === "unavailable" || inconsistent.has(key) ? undefined : rows.get(key);
}

// Schedule only current links. A shared requirement enters the workload once,
// even if several capabilities first list it in the same deadline group.
function workload(now: Capture, keys: string[], current: ReturnType<typeof index>) {
  const rows = keys.map(current).filter((r): r is Row => !!r?.requirements.length);
  const deadlines = [...new Set(rows.flatMap(r => r.deadline === null ? [] : [r.deadline]))].sort((a, b) => a - b);
  const seen = new Set<string>();
  const byDeadline = deadlines.map(deadline => {
    const due = rows.filter(r => r.deadline === deadline);
    const links = due.flatMap(r => r.requirements);
    const additionalRequirements = [...new Set(links)].filter(id => !seen.has(id)).sort();
    for (const id of additionalRequirements) seen.add(id);
    return { deadline, secondsFromCapture: deadline - now.at, capabilities: due.map(r => r.capability),
      additionalRequirements, cumulativeDistinct: seen.size, reusedLinks: links.length - additionalRequirements.length };
  });
  const undated = rows.filter(r => r.deadline === null);
  const incompleteCapabilities = keys.filter(k => current(k)?.coverage !== "complete");
  return { byDeadline, undatedCapabilities: undated.map(r => r.capability),
    undatedOnly: [...new Set(undated.flatMap(r => r.requirements))].filter(id => !seen.has(id)).sort(),
    incompleteCapabilities, completeCurrentLists: now.coverage === "complete" && !incompleteCapabilities.length };
}

export function analyze(query: z.infer<typeof input>, data: z.infer<typeof source>): z.infer<typeof answer> {
  const { account } = input.parse(query);
  const ordered = source.parse(data).captures.sort((a, b) => a.at - b.at);
  const before = ordered.length === 2 ? ordered[0] : undefined, now = ordered.at(-1)!;
  const mode = before ? {} : { mode: "current_due" };
  const wrongScope = ordered.some(c => c.account !== account);
  if (wrongScope || before?.at === now.at) return answer.parse({
    ...mode,
    status: wrongScope ? "scope_mismatch" : "same_time", baselineAt: null, currentAt: null,
    conflicts: [], requirements: [],
  });
  const conflicts = new Set<string>();
  const baseline = before && index(before, conflicts), current = index(now, conflicts);
  let partial = conflicts.size > 0 || ordered.some(c => c.coverage !== "complete" ||
    c.rows.some(r => r.coverage !== "complete" || (r.requirements.length && r.deadline === null)));
  const groups = new Map<string, Group>();
  const missingBaseline: string[] = [], missingCurrent: string[] = [];
  const keys = [...new Set(ordered.flatMap(c => c.rows.map(r => r.capability)))].sort();
  for (const key of keys) {
    const a = baseline?.(key), b = current(key);
    if ((before && !a) || !b) partial = true;
    if (before && !before.rows.some(r => r.capability === key)) missingBaseline.push(key);
    if (!now.rows.some(r => r.capability === key)) missingCurrent.push(key);
    for (const requirement of new Set([...(a?.requirements ?? []), ...(b?.requirements ?? [])])) {
      const had = a?.requirements.includes(requirement), has = b?.requirements.includes(requirement);
      const previousDeadline = had ? a!.deadline : null, currentDeadline = has ? b!.deadline : null;
      const change = !had ? a?.coverage === "complete" ? "new" : "unconfirmed"
        : !has ? b?.coverage === "complete" ? "no_longer_listed" : "unconfirmed"
        : previousDeadline === null || currentDeadline === null ? "unconfirmed"
        : currentDeadline < previousDeadline ? "earlier" : currentDeadline > previousDeadline ? "later" : "unchanged";
      const row: Group = groups.get(requirement) ?? { requirement, earliestObservedDeadline: null, links: [] };
      row.links.push({ capability: key, previousDeadline, currentDeadline, change });
      if (currentDeadline !== null && (row.earliestObservedDeadline === null || currentDeadline < row.earliestObservedDeadline))
        row.earliestObservedDeadline = currentDeadline;
      groups.set(requirement, row);
    }
  }
  return answer.parse({
    ...mode, status: partial ? "partial" : "complete", baselineAt: before?.at ?? null, currentAt: now.at,
    ...(missingBaseline.length || missingCurrent.length ? { missingBaseline, missingCurrent } : {}),
    conflicts: [...conflicts].sort(), workload: workload(now, keys, current),
    requirements: [...groups.values()].sort((a, b) =>
      (a.earliestObservedDeadline ?? Infinity) - (b.earliestObservedDeadline ?? Infinity) ||
      (a.requirement < b.requirement ? -1 : 1)),
  });
}
