// The injected reader is bound to one test account. These are list-time
// networking statuses, with no inference of freshness or device readiness.
import { observe, type ObservationReader } from "@hugr/kernel/ports";
import { z } from "zod";

const path = "/v1/terminal/readers";
const limit = 5, pageLimit = 2;
const location = z.string().regex(/^tml_[A-Za-z0-9]{1,64}$/);
const id = z.string().regex(/^tmr_[A-Za-z0-9]{1,64}$/);
export const request = z.strictObject({ location });
export const policy = z.strictObject({
  accountAlias: z.string().regex(/^[a-z][a-z0-9-]{0,47}$/), location, livemode: z.literal(false),
});

const row = z.strictObject({
  id, location, livemode: z.boolean(), status: z.enum(["online", "offline"]).nullable(),
});
const providerPage = z.object({
  object: z.literal("list"), url: z.literal(path), has_more: z.boolean(),
  data: z.array(z.object({ ...row.shape, object: z.literal("terminal.reader") })).max(limit),
});
const page = z.strictObject({
  after: id.nullable(), hasMore: z.boolean(), rows: z.array(row).max(limit),
});
const evidence = z.strictObject({
  scope: policy, pages: z.array(page).max(pageLimit),
  failure: z.enum(["timeout", "not_found", "unavailable", "access_denied", "rate_limited",
    "malformed", "scope_mismatch", "duplicate"]).nullable(),
});
type Evidence = z.output<typeof evidence>;
type Page = z.output<typeof page>;

function invalidPage(scope: Evidence["scope"], previous: Page[], next: Page) {
  const last = previous.at(-1);
  if ((last && !last.hasMore) || next.after !== (last?.rows.at(-1)?.id ?? null)) return "malformed";
  // Empty continuation contradicts the prior page, even if the list changed in flight.
  if (!next.rows.length && (last || next.hasMore)) return "malformed";
  if (next.rows.some(r => r.location !== scope.location || r.livemode !== scope.livemode)) return "scope_mismatch";
  const ids = [...previous, next].flatMap(p => p.rows.map(r => r.id));
  if (new Set(ids).size !== ids.length) return "duplicate";
}

export async function read(reader: ObservationReader, host: unknown, args: unknown, signal: AbortSignal): Promise<Evidence> {
  const scope = policy.parse(host);
  if (request.parse(args).location !== scope.location) throw new Error("Location outside permitted scope");
  const pages: Page[] = [];
  while (pages.length < pageLimit) {
    const after = pages.at(-1)?.rows.at(-1)?.id ?? null;
    const result = await observe(reader, signal, providerPage, path, {
      location: scope.location, limit: String(limit), ...(after ? { starting_after: after } : {}),
    });
    if (result.state !== "observed") return { scope, pages, failure: result.state };
    const rows = result.value.data.map(({ id, location, livemode, status }) => ({ id, location, livemode, status }));
    const next = { after, hasMore: result.value.has_more, rows };
    const failure = invalidPage(scope, pages, next);
    if (failure) return { scope, pages, failure };
    pages.push(next);
    if (!next.hasMore) break;
  }
  return { scope, pages, failure: null };
}

export function review(host: unknown, args: unknown, raw: unknown) {
  const p = policy.safeParse(host), q = request.safeParse(args), e = evidence.safeParse(raw);
  if (!p.success || !q.success || !e.success) return null;
  const { scope, pages, failure } = e.data;
  if (p.data.accountAlias !== scope.accountAlias || p.data.location !== scope.location ||
      q.data.location !== scope.location) return null;
  if (pages.some((next, i) => invalidPage(scope, pages.slice(0, i), next))) return null;
  const last = pages.at(-1);
  if (!last) return failure ? { answer: "unavailable:" + failure, reason: failure, total: null } : null;
  // A failed next read is possible only when a cursor and page budget remain.
  if ((failure !== null) !== (last.hasMore && pages.length < pageLimit)) return null;
  const rows = pages.flatMap(page => page.rows);
  const online = rows.filter(r => r.status === "online").length;
  const offline = rows.filter(r => r.status === "offline").length;
  const unknown = rows.length - online - offline;
  const reason = last.hasMore ? failure ?? "page_limit" : null;
  const prefix = reason ? `partial:${reason} observed:${rows.length}` : `total:${rows.length}`;
  return {
    answer: `${prefix} online:${online} offline:${offline} unknown:${unknown}`,
    total: reason ? null : rows.length, reason, observed: rows.length, online, offline, unknown,
  };
}
