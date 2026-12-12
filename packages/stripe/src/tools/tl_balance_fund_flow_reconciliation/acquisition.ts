// The host binds the reader to one test account. Balance transactions do not
// independently attest account or mode. This stream has no boundary balances.
import { observe, type ObservationReader } from "@hugr/kernel/ports";
import { z } from "zod";
import { currencyCode, epochSeconds, observationId, signedMinor } from "../../offline/snapshot-report.js";

const path = "/v1/balance_transactions", limit = 3, pageLimit = 2;
export const request = z.strictObject({ currency: currencyCode, windowStart: epochSeconds });
export const policy = z.strictObject({
  ...request.shape, windowEnd: epochSeconds, accountAlias: observationId, livemode: z.literal(false),
}).refine(s => s.windowEnd > s.windowStart && s.windowEnd - s.windowStart <= 86400);

const id = z.string().regex(/^txn_[a-zA-Z0-9]{1,64}$/);
const posting = z.strictObject({
  id, created: epochSeconds, currency: currencyCode, status: z.enum(["available", "pending"]),
  amount: signedMinor, fee: signedMinor, net: signedMinor,
});
const providerPage = z.object({
  object: z.literal("list"), url: z.literal(path), has_more: z.boolean(),
  data: z.array(z.object({ ...posting.shape, object: z.literal("balance_transaction"),
    livemode: z.literal(false).optional() })).max(limit),
});
const page = z.strictObject({ after: id.nullable(), hasMore: z.boolean(), rows: z.array(posting).max(limit) });
const evidence = z.strictObject({
  scope: policy, pages: z.array(page).max(pageLimit),
  failure: z.enum(["timeout", "not_found", "unavailable", "access_denied", "rate_limited",
    "malformed", "duplicate", "scope_mismatch", "net_mismatch"]).nullable(),
});
type Evidence = z.output<typeof evidence>;
type Page = z.output<typeof page>;

function invalid(scope: Evidence["scope"], pages: Page[], next: Page) {
  const previous = pages.at(-1);
  if ((previous && !previous.hasMore) || next.after !== (previous?.rows.at(-1)?.id ?? null)) return "malformed";
  if (!next.rows.length && (previous || next.hasMore)) return "malformed";
  const rows = [...pages.flatMap(p => p.rows), ...next.rows];
  if (rows.some(r => r.currency !== scope.currency || r.created < scope.windowStart || r.created >= scope.windowEnd))
    return "scope_mismatch";
  if (new Set(rows.map(r => r.id)).size !== rows.length) return "duplicate";
  if (rows.some((r, i) => i > 0 && r.created > rows[i - 1]!.created)) return "malformed";
  // As in BalanceSnapshotInput, opposite discrepancies cannot cancel each other.
  if (rows.some(r => r.amount - r.fee !== r.net)) return "net_mismatch";
}

export async function read(reader: ObservationReader, host: unknown, args: unknown, signal: AbortSignal): Promise<Evidence> {
  const scope = policy.parse(host);
  const { currency, windowStart } = request.parse(args);
  if (currency !== scope.currency || windowStart !== scope.windowStart) throw Error("Outside permitted ledger scope");
  const pages: Page[] = [];
  while (pages.length < pageLimit) {
    const previous = pages.at(-1);
    const after = previous?.rows.at(-1)?.id ?? null;
    const result = await observe(reader, signal, providerPage, path, {
      currency, "created[gte]": String(windowStart), "created[lt]": String(scope.windowEnd),
      limit: String(limit), ...(after ? { starting_after: after } : {}),
    });
    if (result.state !== "observed") return { scope, pages, failure: result.state };
    const rows = result.value.data.map(({ object, livemode, ...row }) => row);
    const next = { after, hasMore: result.value.has_more, rows };
    const failure = invalid(scope, pages, next);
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
  if (p.data.accountAlias !== scope.accountAlias || p.data.currency !== scope.currency ||
      p.data.windowStart !== scope.windowStart || p.data.windowEnd !== scope.windowEnd ||
      q.data.currency !== scope.currency || q.data.windowStart !== scope.windowStart) return null;
  if (pages.some((next, i) => invalid(scope, pages.slice(0, i), next))) return null;
  const prefix = `${scope.currency} minor units, test postings only: `;
  const last = pages.at(-1);
  if (!last) return failure ? { answer: prefix + "unavailable:" + failure, reason: failure, observed: null } : null;
  if ((failure !== null) !== (last.hasMore && pages.length < pageLimit)) return null;
  const reason = last.hasMore ? failure ?? "page_limit" : null;
  const rows = pages.flatMap(p => p.rows);
  const observed = { count: rows.length, amount: 0, fees: 0, net: 0, available: 0, pending: 0 };
  for (const row of rows) {
    observed.amount += row.amount;
    observed.fees += row.fee;
    observed.net += row.net;
    observed[row.status] += row.net;
  }
  const { count, amount, fees, net, available, pending } = observed;
  const answer = prefix + (reason ? `partial:${reason} total unknown, ` : "") +
    `${count} ${count === 1 ? "row" : "rows"} amount:${amount} fees:${fees} net:${net} (available:${available} pending:${pending})`;
  return { answer, reason, observed };
}
