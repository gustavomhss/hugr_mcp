import { z } from "zod";

const alias = z.string().min(1).max(32).regex(/^[A-Za-z0-9_-]+$/);
const time = z.int().min(0).max(4_102_444_799);
const coverage = z.enum(["complete", "partial", "unavailable", "access_denied", "timeout", "rate_limited"]);

export const description = "Which eligible emissions have no matching receipt after the grace period, and when was the first gap? Reports observed duplicates separately. Probe results do not certify delivery.";
const scope = { project: alias.describe("Authorized project alias"), drain: alias.describe("Destination alias") };
export const input = z.strictObject({
  ...scope, start: time.describe("Inclusive emission start in Unix seconds"),
  end: time.describe("Inclusive emission end in Unix seconds"),
  graceSeconds: z.int().min(0).max(604800).describe("Allowed delivery delay in seconds"),
}).refine(q => q.start <= q.end);
const emission = z.strictObject({ event: alias, at: time });
const receipt = z.strictObject({ id: alias, event: alias, at: time });
export const source = z.strictObject({
  ...scope, from: time, through: time,
  originCoverage: coverage, destinationCoverage: coverage,
  emissions: z.array(emission).max(40).describe("Eligible events with immutable IDs for this destination"),
  receipts: z.array(receipt).max(80).describe("One receipt ID per recorded arrival, including retries"),
  probe: z.enum(["positive", "negative", "unknown"]),
}).refine(d => d.from <= d.through && [...d.emissions, ...d.receipts].every(r => r.at >= d.from && r.at <= d.through));

const row = z.strictObject({
  event: alias, emittedAt: time.nullable(), firstReceiptAt: time.nullable(),
  extraReceipts: z.int().min(0).max(79),
  status: z.enum(["received", "late", "missing", "waiting", "unknown", "conflict"]),
});
export const answer = z.strictObject({
  decision: z.enum(["gaps", "all_received", "inconclusive", "empty", "wrong_scope"]),
  backlog: z.strictObject({
    peakOverdue: z.int().min(0).max(40), firstPeakAt: time.nullable(),
    openAtCutoff: z.int().min(0).max(40), oldestOpenEvent: alias.nullable(),
    oldestOverdueSeconds: time.nullable(), overdueEventSeconds: z.int().min(0).max(40 * 4_102_444_799),
    waiting: z.int().min(0).max(40),
  }).nullable().optional().describe("Selected emissions overdue from deadline until first receipt or export cutoff, including late arrivals."),
  deliveredCount: z.int().min(0).max(40),
  deadline: z.strictObject({
    status: z.enum(["missed", "met", "inconclusive", "empty"]),
    lateCount: z.int().min(0).max(40), firstLateEvent: alias.nullable(), maxExcessSeconds: time.nullable(),
  }),
  originComplete: z.boolean(), destinationComplete: z.boolean(), probe: source.shape.probe,
  firstGapAt: time.nullable(), conflicts: z.array(alias).max(80), events: z.array(row).max(40),
});

export function analyze(query: z.infer<typeof input>, data: z.infer<typeof source>): z.infer<typeof answer> {
  const q = input.parse(query);
  const d = source.parse(data);
  const out: z.infer<typeof answer> = {
    decision: "wrong_scope", originComplete: false, destinationComplete: false,
    deliveredCount: 0,
    deadline: { status: "inconclusive", lateCount: 0, firstLateEvent: null, maxExcessSeconds: null },
    probe: "unknown", firstGapAt: null, conflicts: [], events: [],
  };
  if (q.project !== d.project || q.drain !== d.drain) return out;
  out.probe = d.probe;
  out.originComplete = d.originCoverage === "complete" && d.from <= q.start && d.through >= q.end;
  out.destinationComplete = d.destinationCoverage === "complete" && d.from <= q.start && d.through >= q.end;
  const arrivals = new Map<string, z.infer<typeof receipt>>();
  const ambiguous = new Set<string>();
  for (const r of d.receipts) {
    const prior = arrivals.get(r.id);
    if (prior && (prior.event !== r.event || prior.at !== r.at)) {
      ambiguous.add(r.event);
      ambiguous.add(prior.event);
      if (!out.conflicts.includes(r.id)) out.conflicts.push(r.id);
    }
    arrivals.set(r.id, r);
  }
  out.conflicts.sort();
  const selected = d.emissions.filter(r => r.at >= q.start && r.at <= q.end);
  for (const event of new Set(selected.map(r => r.event))) {
    const times = new Set(d.emissions.filter(r => r.event === event).map(r => r.at));
    const emittedAt = times.size === 1 ? [...times][0]! : null;
    const matches = [...arrivals.values()].filter(r => r.event === event).sort((a, b) => a.at - b.at);
    const first = matches[0]?.at;
    if (emittedAt === null || ambiguous.has(event) || (first !== undefined && first < emittedAt)) {
      out.events.push({ event, emittedAt, firstReceiptAt: null, extraReceipts: 0, status: "conflict" });
      continue;
    }
    const deadline = emittedAt + q.graceSeconds;
    const status = first !== undefined ? first <= deadline ? "received" : out.destinationComplete ? "late" : "unknown"
      : !out.destinationComplete ? "unknown" : d.through < deadline ? "waiting" : "missing";
    if (status === "missing") out.firstGapAt = Math.min(out.firstGapAt ?? emittedAt, emittedAt);
    out.events.push({ event, emittedAt, firstReceiptAt: first ?? null, extraReceipts: Math.max(0, matches.length - 1), status });
  }
  out.decision = out.firstGapAt !== null ? "gaps"
    : !out.originComplete || !out.destinationComplete || out.conflicts.length ||
      out.events.some(r => r.status !== "received" && r.status !== "late") ? "inconclusive"
    : out.events.length ? "all_received" : "empty";
  out.deliveredCount = out.events.filter(r => r.firstReceiptAt !== null).length;
  out.events.sort((a, b) => (a.emittedAt ?? Number.MAX_SAFE_INTEGER) - (b.emittedAt ?? Number.MAX_SAFE_INTEGER)
    || (a.event < b.event ? -1 : a.event > b.event ? 1 : 0));
  const late = out.events.filter(r => r.status === "late");
  out.deadline = {
    status: late.length || out.decision === "gaps" ? "missed"
      : out.decision === "all_received" ? "met" : out.decision === "empty" ? "empty" : "inconclusive",
    lateCount: late.length,
    firstLateEvent: late[0]?.event ?? null,
    maxExcessSeconds: late.length ? Math.max(...late.map(r => r.firstReceiptAt! - r.emittedAt! - q.graceSeconds)) : null,
  };
  out.backlog = null;
  if (out.originComplete && out.destinationComplete && !out.conflicts.length &&
      !out.events.some(r => r.status === "conflict")) {
    const open = out.events.filter(r => r.status === "missing");
    const misses = [...late, ...open].map(r => ({
      due: r.emittedAt! + q.graceSeconds, arrived: r.firstReceiptAt,
    }));
    // A first receipt at the same second another deadline expires frees
    // its slot before the new event becomes overdue.
    let peakOverdue = 0, firstPeakAt: number | null = null;
    for (const at of misses.map(r => r.due).sort((a, b) => a - b)) {
      const overdue = misses.filter(r => r.due <= at && (r.arrived === null || at < r.arrived)).length;
      if (overdue > peakOverdue) { peakOverdue = overdue; firstPeakAt = at; }
    }
    out.backlog = {
      peakOverdue, firstPeakAt, openAtCutoff: open.length, oldestOpenEvent: open[0]?.event ?? null,
      oldestOverdueSeconds: open.length ? d.through - open[0]!.emittedAt! - q.graceSeconds : null,
      overdueEventSeconds: misses.reduce((n, r) => n + (r.arrived ?? d.through) - r.due, 0),
      waiting: out.events.filter(r => r.status === "waiting").length,
    };
  }
  return out;
}
