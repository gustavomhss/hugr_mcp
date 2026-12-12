// Preserve all observed links in a bounded page. No card or amount fields leave
// the collector. The list cannot prove absence until its completeness is known.
import { z } from "zod";
import { observe, type ObservationReader } from "@hugr/kernel/ports";

const id = z.string().regex(/^[a-zA-Z0-9_-]{1,128}$/);
const selection = z.union([z.strictObject({ disputeId: id }), z.strictObject({ transactionId: id })]);
const dispute = z.object({ id, transaction: id });
const disputes = z.object({ data: z.array(dispute).max(10), has_more: z.boolean() });
const transaction = z.object({ id, authorization: id.nullable() });
const authorization = z.object({ id });
const root = "/v1/issuing/";

export async function inspectChain(reader: ObservationReader, raw: unknown, signal: AbortSignal) {
  const input = selection.parse(raw);
  let transactionId: string;
  if ("disputeId" in input) {
    const d = await observe(reader, signal, dispute, root + "disputes/" + input.disputeId);
    if (d.state !== "observed") return { state: "unavailable", source: "dispute", reason: d.state } as const;
    if (d.value.id !== input.disputeId) return { state: "dispute_mismatch" } as const;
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
  const rows = list?.value.data ?? [];
  if (rows.some(d => d.transaction !== transactionId) || new Set(rows.map(d => d.id)).size !== rows.length) {
    return { ...context, state: "dispute_mismatch" } as const;
  }
  const disputeIds = "disputeId" in input ? [input.disputeId] : rows.map(d => d.id).sort();
  const state = list?.value.has_more ? "partial" : !disputeIds.length ? "absent"
    : authState !== "matched" ? "incomplete" : "linked";
  return { ...context, state, disputeIds, selection: list ? "transaction" : "single_dispute" } as const;
}
