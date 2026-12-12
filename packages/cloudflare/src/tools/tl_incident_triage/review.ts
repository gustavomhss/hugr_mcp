// Public page-wide report lifetimes. The reader is scoped to Cloudflare Status.
// A latest-50 feed offers no continuous observation coverage or account attribution.
import { observe, type ObservationReader } from "@hugr/kernel/ports";
import { z } from "zod";

const id = z.string().regex(/^[a-z0-9]{1,64}$/);
const timestamp = z.iso.datetime({ offset: true }).refine(t =>
  !/\.\d{4}/.test(t) && Number.isFinite(Date.parse(t)));
export const request = z.strictObject({ pageId: id });
export const policy = z.strictObject({ pageId: id, since: timestamp, until: timestamp })
  .refine(({ since, until }) => {
    const width = Date.parse(until) - Date.parse(since);
    return width > 0 && width <= 86_400_000;
  });

function scope(host: unknown, args: unknown) {
  const p = policy.safeParse(host), q = request.safeParse(args);
  return p.success && q.success && p.data.pageId === q.data.pageId ? p.data : null;
}

const incident = z.object({
  id, page_id: id, status: z.enum(["investigating", "identified", "monitoring", "resolved", "postmortem"]),
  started_at: timestamp, resolved_at: timestamp.nullable(),
});
const page = z.object({ id, updated_at: timestamp });
const feed = z.object({ page, incidents: z.array(incident).max(50) });
const failure = z.enum(["timeout", "rate_limited", "unavailable", "not_found", "access_denied",
  "malformed", "page_mismatch", "stale"]);
const evidence = z.union([
  z.strictObject({ scope: policy, reason: failure }),
  z.strictObject({ scope: policy, page: page.strict(), incidents: z.array(incident.strict()).max(50) }),
]);

function problem(selected: z.infer<typeof policy>, { page, incidents }: z.infer<typeof feed>) {
  if (page.id !== selected.pageId || incidents.some(row => row.page_id !== page.id)) return "page_mismatch";
  const asOf = Date.parse(page.updated_at);
  if (asOf < Date.parse(selected.until)) return "stale";
  if (new Set(incidents.map(row => row.id)).size !== incidents.length) return "malformed";
  for (const row of incidents) {
    const start = Date.parse(row.started_at);
    if (start > asOf) return "malformed";
    if (row.resolved_at === null) continue;
    const end = Date.parse(row.resolved_at);
    if ((row.status !== "resolved" && row.status !== "postmortem") || end < start || end > asOf)
      return "malformed";
  }
  return null;
}

export async function read(reader: ObservationReader, host: unknown, args: unknown, signal: AbortSignal):
Promise<z.infer<typeof evidence>> {
  const selected = scope(host, args);
  if (!selected) throw Error("Invalid page or window");
  const result = await observe(reader, signal, feed, "/api/v2/incidents.json");
  if (result.state !== "observed") return { scope: selected, reason: result.state };
  const reason = problem(selected, result.value);
  return reason ? { scope: selected, reason } : { scope: selected, ...result.value };
}

export function review(host: unknown, args: unknown, raw: unknown) {
  const selected = scope(host, args), parsed = evidence.safeParse(raw);
  if (!selected || !parsed.success) return null;
  const data = parsed.data;
  if (data.scope.pageId !== selected.pageId || data.scope.since !== selected.since ||
      data.scope.until !== selected.until) return null;
  if ("reason" in data) return { ...data, answer: `Incident timing unavailable (${data.reason}).` };
  if (problem(selected, data)) return null;

  const from = Date.parse(selected.since), to = Date.parse(selected.until);
  const spans: { startMs: number; endMs: number }[] = [];
  let unknown = 0, timed = 0;
  // Clip to [from, to), then merge both overlaps and adjacent spans.
  for (const row of data.incidents.slice().sort((a, b) => Date.parse(a.started_at) - Date.parse(b.started_at))) {
    const startMs = Math.max(from, Date.parse(row.started_at));
    if (startMs >= to) continue;
    if (row.resolved_at === null) {
      unknown++;
      continue;
    }
    const endMs = Math.min(to, Date.parse(row.resolved_at));
    if (endMs <= startMs) continue;
    timed++;
    const last = spans.at(-1);
    if (last && startMs <= last.endMs) last.endMs = Math.max(last.endMs, endMs);
    else spans.push({ startMs, endMs });
  }
  const seconds = spans.reduce((sum, s) => sum + (s.endMs - s.startMs), 0) / 1000;
  const count = timed === 1 ? "1 closed incident overlaps" : `${timed} closed incidents overlap`;
  const summary = timed ? `${count} in ${spans.length} span${spans.length === 1 ? "" : "s"} totaling ${seconds}s`
    : "No timed overlap";
  const limit = data.incidents.length === 50 ? "Latest 50 only" : "Recent feed only";
  const answer = data.incidents.length === 0 ? "Empty recent feed, downtime unknown."
    : `${summary}, ${unknown} unknown end${unknown === 1 ? "" : "s"} before cutoff. ${limit}, downtime unknown.`;
  return { ...data, spans, timed, unknown, seconds, answer };
}
