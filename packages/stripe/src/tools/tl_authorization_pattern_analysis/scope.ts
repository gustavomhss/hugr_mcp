// The reader is bound to one test account. One bounded list per half-open
// creation interval prevents the later cohort from consuming both budgets.
import { observe, type ObservationReader } from "@hugr/kernel/ports";
import { z } from "zod";

const path = "/v1/issuing/authorizations", limit = 5;
const epoch = z.int().min(0).max(4_102_444_799);
export const request = z.strictObject({ startAt: epoch, cohortSeconds: z.int().min(1).max(86_400) });
export const policy = z.strictObject({
  ...request.shape, accountAlias: z.string().regex(/^[a-z][a-z0-9-]{0,47}$/), livemode: z.literal(false),
}).refine(s => s.startAt + 2 * s.cohortSeconds <= 4_102_444_799);

const status = z.enum(["closed", "expired", "pending", "reversed"]);
const row = z.strictObject({ created: epoch, status });
const page = z.object({
  object: z.literal("list"), url: z.literal(path), has_more: z.boolean(),
  data: z.array(z.object({
    ...row.shape, id: z.string().regex(/^iauth_[A-Za-z0-9]{1,64}$/),
    object: z.literal("issuing.authorization"), livemode: z.boolean(),
  })).max(limit),
});
const bounds = { from: epoch, until: epoch };
const cohort = z.union([
  z.strictObject({ ...bounds, rows: z.array(row).max(limit), hasMore: z.boolean() }),
  z.strictObject({ ...bounds, failure: z.enum(["timeout", "not_found", "unavailable", "access_denied",
    "rate_limited", "malformed", "scope_mismatch", "duplicate"]) }),
]);
const evidence = z.strictObject({ scope: policy, earlier: cohort, later: cohort });
type Cohort = z.output<typeof cohort>;

function invalid(c: Cohort) {
  if ("failure" in c) return;
  if (c.hasMore && !c.rows.length) return "malformed";
  if (c.rows.some(r => r.created < c.from || r.created >= c.until)) return "scope_mismatch";
  if (c.rows.some((r, i) => i > 0 && r.created > c.rows[i - 1]!.created)) return "malformed";
}

export async function read(reader: ObservationReader, host: unknown, args: unknown, signal: AbortSignal): Promise<z.output<typeof evidence>> {
  const scope = policy.parse(host);
  const { startAt, cohortSeconds } = request.parse(args);
  if (startAt !== scope.startAt || cohortSeconds !== scope.cohortSeconds) throw Error("Outside permitted window");
  const seen = new Set<string>();
  let overlap = false;
  async function collect(from: number): Promise<Cohort> {
    const window = { from, until: from + cohortSeconds };
    const result = await observe(reader, signal, page, path, {
      "created[gte]": String(from), "created[lt]": String(window.until), limit: String(limit),
    });
    if (result.state !== "observed") return { ...window, failure: result.state };
    const { data, has_more } = result.value;
    if (data.some(r => r.livemode)) return { ...window, failure: "scope_mismatch" };
    const rows = data.map(({ created, status }) => ({ created, status }));
    const value = { ...window, rows, hasMore: has_more };
    const failure = invalid(value);
    if (failure) return { ...window, failure };
    // Check identity across the two pages locally. No provider IDs are emitted.
    if (data.some(r => seen.has(r.id))) overlap = true;
    const previous = seen.size;
    for (const r of data) seen.add(r.id);
    if (seen.size !== previous + rows.length) return { ...window, failure: "duplicate" };
    return value;
  }
  const earlier = await collect(startAt);
  const later = await collect(startAt + cohortSeconds);
  if (overlap) return { scope, earlier: { from: earlier.from, until: earlier.until, failure: "duplicate" }, later };
  return { scope, earlier, later };
}

function summarize(c: Cohort) {
  if ("failure" in c) return { text: "unavailable:" + c.failure, failure: c.failure, counts: null, total: null };
  const counts = { closed: 0, expired: 0, pending: 0, reversed: 0 };
  for (const r of c.rows) counts[r.status]++;
  const text = status.options.map(key => counts[key]).join("/") + (c.hasMore ? "(partial, total unknown)" : "");
  return { text, counts, total: c.hasMore ? null : c.rows.length, partial: c.hasMore };
}

export function review(host: unknown, args: unknown, raw: unknown) {
  const p = policy.safeParse(host), q = request.safeParse(args), e = evidence.safeParse(raw);
  if (!p.success || !q.success || !e.success) return null;
  const { scope, earlier, later } = e.data;
  const { startAt, cohortSeconds } = scope;
  if (p.data.accountAlias !== scope.accountAlias || p.data.startAt !== startAt || p.data.cohortSeconds !== cohortSeconds ||
      q.data.startAt !== startAt || q.data.cohortSeconds !== cohortSeconds ||
      earlier.from !== startAt || earlier.until !== startAt + cohortSeconds ||
      later.from !== earlier.until || later.until !== startAt + 2 * cohortSeconds || invalid(earlier) || invalid(later)) return null;
  const a = summarize(earlier), b = summarize(later);
  const answer = `test snapshot only ${status.options.join("/")} earlier:${a.text} later:${b.text}`;
  return { answer, earlier: a, later: b };
}
