// Preserve all observed links across bounded pages. No card or amount fields leave
// the collector. The list cannot prove absence until its completeness is known.
import { z } from "zod";
import { observe, type ObservationReader } from "@hugr/kernel/ports";

const id = z.string().regex(/^[a-zA-Z0-9_-]{1,128}$/);
export const selection = z.union([z.strictObject({ disputeId: id }), z.strictObject({ transactionId: id })]);
const created = z.number().int().nonnegative().max(253402300799).optional();
const dispute = z.object({ id, transaction: id, created });
const disputes = z.object({ data: z.array(dispute).max(10), has_more: z.boolean() });
const transaction = z.object({ id, authorization: id.nullable(), created });
const authorization = z.object({ id, created });
const root = "/v1/issuing/";

export async function inspectChain(reader: ObservationReader, raw: unknown, signal: AbortSignal, pageLimit = 1) {
  const input = selection.parse(raw);
  const limit = z.number().int().min(1).max(4).parse(pageLimit);
  const rows: z.infer<typeof dispute>[] = [];
  let transactionId: string;
  if ("disputeId" in input) {
    const d = await observe(reader, signal, dispute, root + "disputes/" + input.disputeId);
    if (d.state !== "observed") return { state: "unavailable", source: "dispute", reason: d.state } as const;
    if (d.value.id !== input.disputeId) return { state: "dispute_mismatch" } as const;
    rows.push(d.value);
    transactionId = d.value.transaction;
  } else transactionId = input.transactionId;

  const tx = await observe(reader, signal, transaction, root + "transactions/" + transactionId);
  if (tx.state !== "observed") return { state: "unavailable", source: "transaction", reason: tx.state } as const;
  if (tx.value.id !== transactionId) return { state: "transaction_mismatch" } as const;

  const authId = tx.value.authorization;
  const [list, auth] = await Promise.all([
    "transactionId" in input ? observe(reader, signal, disputes, root + "disputes", {
      transaction: transactionId, limit: "10",
    }) : null,
    authId ? observe(reader, signal, authorization, root + "authorizations/" + authId) : null,
  ]);
  const authState = !auth ? "no_reference" : auth.state !== "observed" ? auth.state
    : auth.value.id === authId ? "matched" : "identity_mismatch";
  const context = { transactionId, authorizationId: authId, authorizationState: authState };
  if (list && list.state !== "observed") {
    return { ...context, state: "unavailable", source: "disputes", reason: list.state } as const;
  }
  const seen = new Set<string>();
  let current = list?.state === "observed" ? list.value : undefined;
  let partial: string | undefined;
  for (let page = 1; current; page++) {
    for (const row of current.data) {
      if (row.transaction !== transactionId || seen.has(row.id)) {
        return { ...context, state: "dispute_mismatch", observedIds: [...seen] } as const;
      }
      seen.add(row.id);
      rows.push(row);
    }
    if (!current.has_more) break;
    const last = current.data.at(-1);
    if (!last || page === limit) {
      partial = !last ? "missing_cursor" : "page_limit";
      break;
    }
    const next = await observe(reader, signal, disputes, root + "disputes", {
      transaction: transactionId, limit: "10", starting_after: last.id,
    });
    if (next.state !== "observed") { partial = next.state; break; }
    current = next.value;
  }
  const disputeIds = rows.map(d => d.id).sort();
  const authTime = auth?.state === "observed" && authState === "matched" ? auth.value.created : undefined;
  const txTime = tx.value.created;
  const backwards = txTime !== undefined && ((authTime !== undefined && authTime > txTime)
    || rows.some(d => d.created !== undefined && d.created < txTime));
  const chronology = backwards ? "conflict" : txTime === undefined || authTime === undefined ||
    !rows.length || rows.some(d => d.created === undefined) || partial ? "unknown" : "consistent";
  const state = partial ? "partial" : !disputeIds.length ? "absent"
    : authState !== "matched" || backwards ? "incomplete" : "linked";
  return { ...context, state, disputeIds, selection: list ? "transaction" : "single_dispute",
    chronology, ...(partial ? { reason: partial } : {}) } as const;
}
