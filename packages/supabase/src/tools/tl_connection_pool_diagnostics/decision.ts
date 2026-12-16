import { z } from "zod";

export const description = "Which selected pool sides show high utilization and a positive queue in at least two consecutive minute buckets? Local project readings only, not individual wait durations or causation.";
const alias = z.string().min(1).regex(/^[a-zA-Z0-9_-]+$/);
const project = alias.max(32);
const minute = z.int().min(0).max(4_102_444_740).multipleOf(60);
const minutes = z.int().min(1).max(10);
const count = z.int().min(0).max(1_000_000_000);
const series = z.strictObject({ pool: alias.max(24), side: z.enum(["client", "server"]) });
const sample = series.extend({ minute });
const coverage = z.enum(["complete", "partial"]);
const key = (row: z.infer<typeof series>) => row.pool + "/" + row.side;

export const input = z.strictObject({
  project: project.describe("Authorized project alias"),
  start: minute.max(4_102_444_200).describe("First minute start in Unix seconds, divisible by 60"),
  minutes: minutes.describe("Number of consecutive one-minute buckets to review"),
  reviewAtPercent: z.int().min(1).max(100).describe("Inclusive connection utilization threshold in percent"),
});

export const source = z.strictObject({
  project,
  series: z.array(series).min(1).max(4),
  utilization: z.strictObject({
    coverage, rows: z.array(sample.extend({ connections: count, capacity: count })).max(40),
  }),
  queues: z.strictObject({
    coverage, rows: z.array(sample.extend({ waiting: count })).max(40),
  }),
}).refine(data => {
  const selected = new Set(data.series.map(key));
  return selected.size === data.series.length &&
    [...data.utilization.rows, ...data.queues.rows].every(row => selected.has(key(row)));
}, "Readings must belong to a unique selected pool side");

const episode = z.strictObject({
  start: minute, minutes, peakWaiting: count.nullable(), peakWaitingMinute: minute.nullable(),
  maxUtilizationPercent: z.number().min(0).max(100_000_000_000),
});
const gap = z.strictObject({
  minute,
  utilization: z.enum(["known", "missing", "conflict", "zero_capacity"]),
  queue: z.enum(["known", "missing", "conflict"]),
});
export const answer = z.strictObject({
  decision: z.enum(["persistent_observed", "no_persistence_observed", "inconclusive"]),
  capacitySensitivity: z.array(series.extend({
    observedLowerBound: z.int().min(0).max(100_000_000_000),
    minimumAddedSlots: z.int().min(0).max(100_000_000_000).nullable(),
    bindingPairStart: minute.nullable(),
    queuedBelowThreshold: z.array(minute).max(10),
  })).max(4).optional(),
  series: z.array(series.extend({
    highUtilization: z.array(episode).max(5),
    highWithQueue: z.array(episode).max(5),
    gaps: z.array(gap).max(10),
  })).max(4),
});

function append(runs: z.infer<typeof episode>[], at: number, percent: number, waiting: number | null) {
  const previous = runs.at(-1);
  if (!previous || previous.start + previous.minutes * 60 !== at) {
    runs.push({ start: at, minutes: 1, peakWaiting: waiting,
      peakWaitingMinute: waiting === null ? null : at, maxUtilizationPercent: percent });
    return;
  }
  previous.minutes++;
  previous.maxUtilizationPercent = Math.max(previous.maxUtilizationPercent, percent);
  if (waiting !== null && (previous.peakWaiting === null || waiting > previous.peakWaiting)) {
    previous.peakWaiting = waiting;
    previous.peakWaitingMinute = at;
  }
}

type Result = z.infer<typeof answer>;
export function analyze(query: z.infer<typeof input>, data: z.infer<typeof source>): Result {
  if (query.project !== data.project) throw new Error("Project outside host scope");
  const capacitySensitivity: NonNullable<Result["capacitySensitivity"]> = [];
  const results = [...data.series].sort((a, b) => key(a) < key(b) ? -1 : key(a) > key(b) ? 1 : 0)
    .map<Result["series"][number]>(item => {
      const highUtilization: z.infer<typeof episode>[] = [];
      const highWithQueue: z.infer<typeof episode>[] = [];
      const gaps: z.infer<typeof gap>[] = [];
      let previousSlots = 0, observedLowerBound = 0;
      let bindingPairStart: number | null = null;
      const queuedBelowThreshold: number[] = [];
      for (let i = 0; i < query.minutes; i++) {
        const at = query.start + i * 60;
        const matches = (row: z.infer<typeof sample>) => row.minute === at && key(row) === key(item);
        const usage = data.utilization.rows.filter(matches);
        const waits = data.queues.rows.filter(matches);
        const u = usage[0], w = waits[0];
        // Identical retransmissions describe one bucket. Never choose between conflicting readings.
        const utilization = !u ? "missing"
          : usage.some(r => r.connections !== u.connections || r.capacity !== u.capacity) ? "conflict"
          : u.capacity === 0 ? "zero_capacity" : "known";
        const queue = !w ? "missing" : waits.some(r => r.waiting !== w.waiting) ? "conflict" : "known";
        if (utilization !== "known" || queue !== "known") gaps.push({ minute: at, utilization, queue });
        let slots = 0;
        if (u && utilization === "known" && u.connections * 100 >= u.capacity * query.reviewAtPercent) {
          const percent = u.connections * 100 / u.capacity;
          const waiting = w && queue === "known" ? w.waiting : null;
          append(highUtilization, at, percent, waiting);
          if (waiting !== null && waiting > 0) {
            append(highWithQueue, at, percent, waiting);
            // Freeze both readings. Equality still qualifies, so go strictly below the threshold.
            slots = Math.floor(u.connections * 100 / query.reviewAtPercent) + 1 - u.capacity;
          }
        } else if (utilization === "known" && queue === "known" && w && w.waiting > 0) {
          queuedBelowThreshold.push(at);
        }
        // Breaking either minute breaks a pair. A uniform increment must break every pair.
        const pair = Math.min(previousSlots, slots);
        if (pair > observedLowerBound) {
          observedLowerBound = pair;
          bindingPairStart = at - 60;
        }
        previousSlots = slots;
      }
      const complete = !gaps.length && data.utilization.coverage === "complete" && data.queues.coverage === "complete";
      capacitySensitivity.push({ ...item, observedLowerBound, bindingPairStart, queuedBelowThreshold,
        minimumAddedSlots: complete ? observedLowerBound : null });
      return { ...item, highUtilization, highWithQueue, gaps };
    });
  const persistent = results.some(r => r.highWithQueue.some(e => e.minutes >= 2));
  const incomplete = data.utilization.coverage === "partial" || data.queues.coverage === "partial"
    || results.some(r => r.gaps.length > 0);
  return {
    decision: persistent ? "persistent_observed" : incomplete ? "inconclusive" : "no_persistence_observed",
    series: results, capacitySensitivity,
  };
}
