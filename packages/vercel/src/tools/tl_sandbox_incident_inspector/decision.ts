import { z } from "zod";

const alias = z.string().min(1).max(32).regex(/^[A-Za-z0-9_-]+$/);
const time = z.int().min(0).max(4_102_444_799);
const coverage = z.enum(["complete", "partial", "unavailable", "access_denied", "timeout", "rate_limited"]);

export const description = "Which running attempts exceed the execution limit once queue time is removed? Uses sandbox metadata only. Unknown starts remain unresolved. No hang or termination decision.";
export const input = z.strictObject({
  sandbox: alias.describe("Authorized sandbox alias"),
  limitSeconds: z.int().min(1).max(604800).describe("Inclusive execution budget in seconds"),
});
const key = { command: alias, attempt: alias };
const command = z.strictObject({
  ...key, createdAt: time, state: z.enum(["queued", "running", "finished", "unknown"]),
});
const start = z.strictObject({ ...key, startedAt: time });
const supervised = z.strictObject({
  sandbox: alias, capturedAt: time,
  commands: z.strictObject({ coverage, rows: z.array(command).max(32) }),
  starts: z.strictObject({ sandbox: alias, coverage, rows: z.array(start).max(48) }),
}).describe("One current state per attempt ID and an independent start ledger in Unix seconds");
const startsOnly = z.strictObject({
  mode: z.literal("starts_only"), sandbox: alias, capturedAt: time,
  starts: z.array(z.strictObject({ attempt: alias, startedAt: time, exitRecorded: z.boolean() })).max(32),
}).refine(d => d.starts.every(s => s.startedAt <= d.capturedAt) &&
  new Set(d.starts.map(s => s.attempt)).size === d.starts.length);
export const source = z.union([supervised, startsOnly]);

const finding = z.strictObject({
  attempt: alias, command: alias.nullable(), createdAt: time.nullable(), startedAt: time.nullable(),
  queueSeconds: time.nullable(), executionSeconds: time.nullable(),
  status: z.enum(["above_limit", "within_limit", "queued", "finished", "unknown_state",
    "missing_start", "start_unavailable", "conflict", "invalid_time"]),
});
const count = z.int().min(0).max(32);
const rowIndex = count.max(31);
const limitSensitivity = z.strictObject({
  runningConsidered: count, ageAboveLimit: count, queueExplains: count,
  minimumAboveLimit: count, maximumAboveLimit: count,
  unresolved: z.array(z.strictObject({
    row: rowIndex, basis: z.enum(["creation_to_capture", "disputed_starts"]),
    minimumSeconds: time, maximumSeconds: time,
  })).max(32),
  excludedConflictsOrClocks: z.array(rowIndex).max(32),
  nextTimedExcessInSeconds: z.int().min(1).max(604801).nullable(), nextTimedRows: z.array(rowIndex).max(32),
}).describe("Conditional bounds for observed running attempts. Row numbers index attempts. Next crossing assumes uninterrupted execution.");
export const answer = z.strictObject({
  selection: z.enum(["complete", "partial", "wrong_sandbox"]),
  capturedAt: time.nullable(), aboveLimit: z.array(alias).max(32),
  unmatchedStarts: z.array(alias).max(48), attempts: z.array(finding).max(32),
  limitSensitivity: limitSensitivity.optional(),
});

function reviewLimit(attempts: z.infer<typeof finding>[], d: z.infer<typeof supervised>, limit: number) {
  const review: z.infer<typeof limitSensitivity> = {
    runningConsidered: 0, ageAboveLimit: 0, queueExplains: 0, minimumAboveLimit: 0, maximumAboveLimit: 0,
    unresolved: [], excludedConflictsOrClocks: [], nextTimedExcessInSeconds: null, nextTimedRows: [],
  };
  attempts.forEach((r, row) => {
    const created = r.createdAt;
    if (created === null || r.status === "invalid_time") {
      review.excludedConflictsOrClocks.push(row);
      return;
    }
    const age = d.capturedAt - created;
    let minimum = r.executionSeconds, maximum = minimum;
    if (r.status === "conflict") {
      // Only model competing start times for the same, consistently
      // supervised running attempt. No arbitrary winner among clock readings.
      const starts = d.starts.rows.filter(s => s.attempt === r.attempt);
      if (created > d.capturedAt || !d.commands.rows.some(c => c.attempt === r.attempt && c.state === "running") ||
          starts.some(s => s.command !== r.command || s.startedAt < created || s.startedAt > d.capturedAt)) {
        review.excludedConflictsOrClocks.push(row);
        return;
      }
      const seconds = starts.map(s => d.capturedAt - s.startedAt);
      minimum = Math.min(...seconds);
      maximum = Math.max(...seconds);
      review.unresolved.push({ row, basis: "disputed_starts", minimumSeconds: minimum, maximumSeconds: maximum });
    } else if (r.status === "missing_start" || r.status === "start_unavailable") {
      minimum = 0;
      maximum = age;
      review.unresolved.push({ row, basis: "creation_to_capture", minimumSeconds: 0, maximumSeconds: age });
    } else if (r.executionSeconds !== null && r.executionSeconds <= limit) {
      if (age > limit) review.queueExplains++;
      const next = limit + 1 - r.executionSeconds;
      if (review.nextTimedExcessInSeconds === null || next < review.nextTimedExcessInSeconds) {
        review.nextTimedExcessInSeconds = next;
        review.nextTimedRows = [];
      }
      if (next === review.nextTimedExcessInSeconds) review.nextTimedRows.push(row);
    }
    if (minimum === null || maximum === null) return;
    review.runningConsidered++;
    if (age > limit) review.ageAboveLimit++;
    if (minimum > limit) review.minimumAboveLimit++;
    if (maximum > limit) review.maximumAboveLimit++;
  });
  return review;
}

const snapshotInput = input.omit({ limitSeconds: true });
export function snapshotFor(data: z.infer<typeof source>) {
  return "mode" in data ? {
    input: snapshotInput,
    description: "List command start times and recorded exits. A start alone cannot establish running state or duration.",
  } : undefined;
}

export function analyze(query: z.infer<typeof input> | z.infer<typeof snapshotInput>, data: z.infer<typeof source>): z.infer<typeof answer> {
  const d = source.parse(data);
  const out: z.infer<typeof answer> = {
    selection: "wrong_sandbox", capturedAt: null, aboveLimit: [], unmatchedStarts: [], attempts: [],
  };
  if (query.sandbox !== d.sandbox) return out;
  if ("mode" in d) {
    out.capturedAt = d.capturedAt;
    out.selection = "partial";
    for (const s of d.starts) {
      out.attempts.push({ attempt: s.attempt, command: null, createdAt: null, startedAt: s.startedAt,
        queueSeconds: null, executionSeconds: null, status: s.exitRecorded ? "finished" : "unknown_state" });
    }
    return out;
  }
  const q = input.parse(query);
  if (q.sandbox !== d.starts.sandbox) return out;
  out.capturedAt = d.capturedAt;
  out.selection = d.commands.coverage === "complete" && d.starts.coverage === "complete" ? "complete" : "partial";
  const ids = new Set(d.commands.rows.map(c => c.attempt));
  out.unmatchedStarts = [...new Set(d.starts.rows.map(r => r.attempt).filter(id => !ids.has(id)))].sort();
  for (const attempt of [...ids].sort()) {
    const states = d.commands.rows.filter(c => c.attempt === attempt);
    const starts = d.starts.rows.filter(s => s.attempt === attempt);
    const c = states[0]!;
    const row: z.infer<typeof finding> = {
      attempt, command: null, createdAt: null, startedAt: null,
      queueSeconds: null, executionSeconds: null, status: "conflict",
    };
    out.attempts.push(row);
    if (states.some(r => r.command !== c.command || r.createdAt !== c.createdAt || r.state !== c.state)) continue;
    row.command = c.command;
    row.createdAt = c.createdAt;
    if (starts.some(s => s.command !== c.command || s.startedAt !== starts[0]?.startedAt)) continue;
    const started = starts[0]?.startedAt;
    row.startedAt = started ?? null;
    if (c.createdAt > d.capturedAt || (started !== undefined && (started < c.createdAt || started > d.capturedAt))) {
      row.status = "invalid_time";
      continue;
    }
    if (c.state === "queued") {
      if (started !== undefined) continue;
      row.queueSeconds = d.capturedAt - c.createdAt;
      row.status = "queued";
      continue;
    }
    if (started !== undefined) row.queueSeconds = started - c.createdAt;
    if (c.state === "finished") row.status = "finished";
    else if (c.state === "unknown") row.status = "unknown_state";
    else if (started === undefined) row.status = d.starts.coverage === "complete" ? "missing_start" : "start_unavailable";
    else {
      row.executionSeconds = d.capturedAt - started;
      row.status = row.executionSeconds > q.limitSeconds ? "above_limit" : "within_limit";
      if (row.status === "above_limit") out.aboveLimit.push(attempt);
    }
  }
  out.limitSensitivity = reviewLimit(out.attempts, d, q.limitSeconds);
  return out;
}
