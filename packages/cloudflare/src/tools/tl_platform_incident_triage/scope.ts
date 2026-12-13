// Local synthetic port only. The host supplies distinct completion counts for
// [boundary - seconds, boundary) and [boundary, boundary + seconds), in UTC.
import { epochSeconds, observationId } from "@hugr-datadog/shared/protocol/snapshot";
import { observe, type ObservationReader } from "@hugr/kernel/ports";
import { z } from "zod";

const count = z.int().min(0).max(1_000_000_000);
const duration = z.int().min(1).max(86_400);
export const request = z.strictObject({ workload: observationId });
export const policy = z.strictObject({
  workload: observationId, boundary: epochSeconds, seconds: duration, targetPerMinute: count.min(1),
}).refine(({ boundary, seconds }) => epochSeconds.safeParse(boundary - seconds).success &&
  epochSeconds.safeParse(boundary + seconds).success);
type Scope = z.infer<typeof policy>;

function scope(host: unknown, args: unknown) {
  const p = policy.safeParse(host), q = request.safeParse(args);
  return p.success && q.success && p.data.workload === q.data.workload ? p.data : null;
}

// An omitted window is missing. A supplied window must have positive coverage.
const window = z.strictObject({ start: epochSeconds, end: epochSeconds, covered: duration, completed: count });
const windows = z.array(window).max(2);
const response = z.strictObject({ workload: observationId, windows, note: z.unknown().optional() });
const failure = z.enum(["timeout", "unavailable", "not_found", "rate_limited", "access_denied", "malformed",
  "workload_mismatch", "window_mismatch"]);
const evidence = z.union([
  z.strictObject({ scope: policy, reason: failure }),
  z.strictObject({ scope: policy, windows }),
]);

function valid(scope: Scope, rows: z.infer<typeof windows>) {
  const { boundary, seconds } = scope;
  return new Set(rows.map(r => r.start)).size === rows.length && rows.every(r =>
    (r.start === boundary || r.end === boundary) && r.end - r.start === seconds && r.covered <= seconds);
}

export async function read(reader: ObservationReader, host: unknown, args: unknown, signal: AbortSignal):
Promise<z.infer<typeof evidence>> {
  const selected = scope(host, args);
  if (!selected) throw Error("Invalid workload or observation parameters");
  const result = await observe(reader, signal, response, "fixture:workload-totals", {
    workload: selected.workload, boundary: String(selected.boundary), seconds: String(selected.seconds),
  });
  if (result.state !== "observed") return { scope: selected, reason: result.state };
  const { workload, windows } = result.value;
  if (workload !== selected.workload) return { scope: selected, reason: "workload_mismatch" };
  if (!valid(selected, windows)) return { scope: selected, reason: "window_mismatch" };
  return { scope: selected, windows };
}

export function review(host: unknown, args: unknown, raw: unknown) {
  const selected = scope(host, args), parsed = evidence.safeParse(raw);
  if (!selected || !parsed.success) return null;
  const data = parsed.data;
  const { workload, boundary, seconds, targetPerMinute } = selected;
  if (data.scope.workload !== workload || data.scope.boundary !== boundary ||
      data.scope.seconds !== seconds || data.scope.targetPerMinute !== targetPerMinute) return null;
  if ("reason" in data) return { ...data, answer: `Throughput unavailable (${data.reason}). Host totals only.` };
  if (!valid(selected, data.windows)) return null;

  const measure = (start: number) => {
    const row = data.windows.find(r => r.start === start);
    if (!row) return { completed: null, label: "unknown (missing)" };
    if (row.covered !== seconds) return { completed: null, label: `unknown (${row.covered}/${seconds}s)` };
    const met = row.completed * 60 >= targetPerMinute * seconds;
    const rate = Math.round(row.completed * 6000 / seconds) / 100;
    const display = !met && rate === targetPerMinute ? "<" + rate : rate;
    return { completed: row.completed, met, rate, label: `${display}/min (${met ? "met" : "below"})` };
  };
  const previous = measure(boundary - seconds), current = measure(boundary);
  const delta = previous.completed === null || current.completed === null ? null : current.completed - previous.completed;
  const change = delta === null ? "unknown" : `${delta > 0 ? "+" : ""}${delta} units`;
  const answer = `Target ${targetPerMinute}/min, previous ${previous.label}, current ${current.label}, change ${change}. Host totals only.`;
  return { ...data, previous, current, delta, answer };
}
