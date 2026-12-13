// Simulated test-mode Issuing responses only. The injected reader owns one account.
// The two entry points share the projection, with no expansion of related objects.
import { observe, type ObservationReader } from "@hugr/kernel/ports";
import { z } from "zod";

const root = "/v1/issuing/";
const transactionId = z.string().regex(/^ipi_[A-Za-z0-9]{1,120}$/);
const disputeId = z.string().regex(/^idp_[A-Za-z0-9]{1,120}$/);
const authorizationId = z.string().regex(/^iauth_[A-Za-z0-9]{1,120}$/);
export const issuingRequest = z.union([z.strictObject({ transactionId }), z.strictObject({ disputeId })]);
export const issuingPolicy = z.strictObject({ pageLimit: z.int().min(1).max(4) });

const common = { created: z.int().nonnegative().max(253402300799).optional(), livemode: z.literal(false) };
const dispute = z.strictObject({ ...common, object: z.literal("issuing.dispute"), id: disputeId,
  transaction: transactionId });
const transaction = z.strictObject({ ...common, object: z.literal("issuing.transaction"), id: transactionId,
  authorization: authorizationId.nullable(), dispute: disputeId.nullable() });
const authorization = z.strictObject({ ...common, object: z.literal("issuing.authorization"), id: authorizationId,
  transactions: z.array(transaction.partial({ dispute: true })).max(40).optional() });
const page = z.strictObject({ object: z.literal("list"), url: z.literal("/v1/issuing/disputes"),
  data: z.array(dispute).max(10), has_more: z.boolean() });
const failure = z.strictObject({ state: z.enum(["timeout", "not_found", "access_denied", "rate_limited",
  "unavailable", "malformed", "identity_mismatch", "duplicate"]) });
const observation = <T extends z.ZodType>(value: T) =>
  z.union([failure, z.strictObject({ state: z.literal("observed"), value })]);
const evidence = z.strictObject({
  request: issuingRequest, pageLimit: issuingPolicy.shape.pageLimit,
  detail: observation(dispute).nullable(), transaction: observation(transaction).nullable(),
  authorization: observation(authorization).nullable(), pages: z.array(observation(page)).max(4),
});
type Evidence = z.output<typeof evidence>;
const mismatch = { state: "identity_mismatch" } as const;

function validatePage(rows: z.output<typeof dispute>[], tx: string, seen: Set<string>) {
  for (const row of rows) {
    if (row.transaction !== tx) return mismatch;
    if (seen.has(row.id)) return { state: "duplicate" } as const;
    seen.add(row.id);
  }
}

function authorizationConflict(tx: z.output<typeof transaction>, auth: Evidence["authorization"]) {
  if (auth?.state !== "observed") return auth?.state === "identity_mismatch";
  const refs = auth.value.transactions;
  if (!refs) return false;
  const reverse = refs[0];
  return refs.length !== 1 || !reverse || reverse.authorization !== tx.authorization ||
    (reverse.dispute !== undefined && reverse.dispute !== tx.dispute) ||
    (reverse.created !== undefined && tx.created !== undefined && reverse.created !== tx.created);
}

export function restIssuingReader(reader: ObservationReader, policy: unknown) {
  const { pageLimit } = issuingPolicy.parse(policy);
  return async (input: unknown, signal: AbortSignal): Promise<Evidence> => {
    const request = issuingRequest.parse(input);
    const e: Evidence = { request, pageLimit, detail: null, transaction: null, authorization: null, pages: [] };
    let id: string;
    if ("disputeId" in request) {
      const d = await observe(reader, signal, dispute.strip(), root + "disputes/" + request.disputeId);
      if (d.state !== "observed" || d.value.id !== request.disputeId) {
        return { ...e, detail: d.state === "observed" ? mismatch : d };
      }
      e.detail = d;
      id = d.value.transaction;
    } else id = request.transactionId;

    const t = await observe(reader, signal, transaction.strip(), root + "transactions/" + id);
    if (t.state !== "observed" || t.value.id !== id) {
      return { ...e, transaction: t.state === "observed" ? mismatch : t };
    }
    e.transaction = t;
    if ("disputeId" in request && t.value.dispute !== request.disputeId) return e;
    const ref = t.value.authorization;
    if (ref) {
      // Keep only this transaction's reverse witnesses, never unrelated transactions.
      const schema = authorization.strip().extend({
        transactions: z.array(transaction.partial({ dispute: true }).strip()).max(40)
          .transform(rows => rows.filter(row => row.id === id)).optional(),
      });
      const a = await observe(reader, signal, schema, root + "authorizations/" + ref);
      e.authorization = a.state === "observed" && a.value.id !== ref ? mismatch : a;
    }
    if ("disputeId" in request || authorizationConflict(t.value, e.authorization)) return e;

    const seen = new Set<string>();
    const schema = page.strip().extend({ data: z.array(dispute.strip()).max(10) });
    let cursor: string | undefined;
    while (e.pages.length < pageLimit) {
      const p = await observe(reader, signal, schema, root + "disputes", {
        transaction: id, limit: "10", ...(cursor ? { starting_after: cursor } : {}),
      });
      if (p.state !== "observed") { e.pages.push(p); break; }
      const issue = validatePage(p.value.data, id, seen);
      if (issue) { e.pages.push(issue); break; }
      e.pages.push(p);
      cursor = p.value.data.at(-1)?.id;
      if (!p.value.has_more || !cursor) break;
    }
    return e;
  };
}

function failed(state: z.output<typeof failure>["state"]) {
  return { answer: state === "identity_mismatch" || state === "duplicate"
    ? "UNKNOWN/conflict" : "UNKNOWN/unavailable", reason: state };
}

// Revalidate the supplied projection before interpreting it in either MCP arm.
// null denotes an invalid transcript, distinct from a valid upstream failure.
export function reviewIssuing(policy: unknown, input: unknown, raw: unknown) {
  const p = issuingPolicy.safeParse(policy), r = issuingRequest.safeParse(input), parsed = evidence.safeParse(raw);
  if (!p.success || !r.success || !parsed.success) return null;
  const { pageLimit, request, detail, transaction: t, authorization: a, pages } = parsed.data;
  if (p.data.pageLimit !== pageLimit || pages.length > pageLimit) return null;
  if ([detail, t, a].some(point => point?.state === "duplicate")) return null;
  const rows: z.output<typeof dispute>[] = [];
  let id: string;
  if ("disputeId" in r.data) {
    if (!("disputeId" in request) || r.data.disputeId !== request.disputeId || !detail || pages.length) return null;
    if (detail.state !== "observed") return t || a ? null : failed(detail.state);
    if (detail.value.id !== request.disputeId) return null;
    rows.push(detail.value);
    id = detail.value.transaction;
  } else {
    if (!("transactionId" in request) || r.data.transactionId !== request.transactionId || detail) return null;
    id = request.transactionId;
  }
  if (!t) return null;
  if (t.state !== "observed") return a || pages.length ? null : failed(t.state);
  const tx = t.value;
  if (tx.id !== id) return null;
  if ("disputeId" in request && tx.dispute !== request.disputeId) {
    return a ? null : { answer: "UNKNOWN/conflict", reason: "dispute" };
  }
  if (!!tx.authorization !== !!a) return null;
  if (a?.state === "observed" && (a.value.id !== tx.authorization ||
      a.value.transactions?.some(row => row.id !== tx.id))) return null;

  if (authorizationConflict(tx, a)) {
    return pages.length ? null : { answer: "UNKNOWN/conflict", reason: "authorization" };
  }
  if (!detail && !pages.length) return null;

  const seen = new Set<string>();
  let gap: string | undefined;
  for (const [i, current] of pages.entries()) {
    const last = i === pages.length - 1;
    if (current.state !== "observed") {
      if (!last) return null;
      if (!i || current.state === "identity_mismatch" || current.state === "duplicate") return failed(current.state);
      gap = current.state;
      break;
    }
    const { data, has_more } = current.value;
    if (validatePage(data, id, seen) || (!last && (!has_more || !data.length))) return null;
    rows.push(...data);
    if (i > 0 && !data.length) gap = "empty_continuation";
    else if (last && has_more) {
      if (data.length && pages.length !== pageLimit) return null;
      gap = data.length ? "page_limit" : "missing_cursor";
    }
  }

  const auth = a?.state === "observed" ? a.value : null;
  const reverse = auth?.transactions?.[0];
  const conflict = tx.dispute === null ? rows.length > 0 : !gap && !rows.some(row => row.id === tx.dispute);
  const created = tx.created;
  const backwards = created !== undefined && ((auth?.created !== undefined && auth.created > created) ||
    rows.some(row => row.created !== undefined && row.created < created));
  const chronology = backwards ? "conflict" : gap || auth?.created === undefined || tx.created === undefined ||
    !rows.length || rows.some(row => row.created === undefined) ? "unknown" : "consistent";
  const answer = conflict ? "UNKNOWN/conflict" : backwards ? "UNKNOWN/chronology" : gap ? "UNKNOWN/partial"
    : !rows.length ? "ABSENT" : !reverse || chronology === "unknown" ? "UNKNOWN/incomplete" : "LINKED";
  return { answer, chronology, disputeIds: rows.map(row => row.id), ...(gap ? { reason: gap } : {}) };
}
