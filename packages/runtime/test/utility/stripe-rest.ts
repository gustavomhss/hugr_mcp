import { z } from "zod";
import { issuingPolicy, issuingRequest, restIssuingReader, reviewIssuing } from "@hugr/stripe/issuing-rest-pilot";
import { pilot } from "./delivery.js";
import { callPilot } from "./operator.js";
import { type Read, ReadFailure, replay } from "./replay.js";

const input = z.strictObject({ id: z.union([
  issuingRequest.options[0].shape.transactionId, issuingRequest.options[1].shape.disputeId,
]) });
function entry(id: string) {
  return id.startsWith("ipi_") ? { transactionId: id } : { disputeId: id };
}

export function issuingPilot(reader: Parameters<typeof restIssuingReader>[0], hostPolicy: unknown, mode: "composite" | "batch") {
  const policy = issuingPolicy.parse(hostPolicy);
  const read = restIssuingReader(reader, policy);
  const composite = mode === "composite";
  return pilot(composite ? "inspect_issuing_chain" : "read_issuing_chain",
    "Review Stripe Issuing references and timestamps for one test transaction (ipi_) or dispute (idp_).",
    input, async ({ id }, signal) => {
      const args = entry(id);
      const evidence = await read(args, signal);
      return { evidence, answer: composite ? reviewIssuing(policy, args, evidence)?.answer ?? null : null };
    });
}

const root = "/v1/issuing/";
const tx = { object: "issuing.transaction", id: "ipi_T1", authorization: "iauth_A1",
  dispute: "idp_D1", created: 200, livemode: false, metadata: { note: "private" } };
const dispute = { id: "idp_D1", object: "issuing.dispute", transaction: tx.id,
  created: 300, livemode: false, evidence: { note: "private" } };
const auth = { id: "iauth_A1", object: "issuing.authorization", transactions: [tx], created: 100, livemode: false };
const getTx = { path: root + "transactions/ipi_T1", result: tx };
const getAuth = { path: root + "authorizations/iauth_A1", result: auth };
const detail = { path: root + "disputes/idp_D1", result: dispute };
function page(data: typeof dispute[], has_more = false, after?: string): Read {
  return { path: root + "disputes", query: { transaction: tx.id, limit: "10", ...(after ? { starting_after: after } : {}) },
    result: { object: "list", url: root + "disputes", data, has_more } };
}
const next = page([{ ...dispute, id: "idp_D2", created: 290 }], false, "idp_D1");
const initial = page([dispute], true);
const unlinked = { ...tx, dispute: null };
const fromTransaction = (...reads: Read[]) => ({ id: tx.id, reads });
export const stripeCases = {
  byDispute: { id: dispute.id, reads: [detail, getTx, getAuth] },
  byTransaction: fromTransaction(getTx, getAuth, page([dispute])),
  absent: fromTransaction({ ...getTx, result: unlinked },
    { ...getAuth, result: { ...auth, transactions: [unlinked] } }, page([])),
  twoPages: fromTransaction(getTx, getAuth, initial, next),
  partial: fromTransaction(getTx, getAuth, initial, { ...next, result: new ReadFailure("timeout") }),
  unavailable: fromTransaction(getTx, getAuth, { ...initial, result: new ReadFailure("timeout") }),
  noAuthorization: fromTransaction({ ...getTx, result: { ...tx, authorization: null } }, page([dispute])),
  wrongTransaction: fromTransaction({ ...getTx, result: { ...tx, id: "ipi_Other" } }),
  backwards: fromTransaction(getTx, getAuth, page([{ ...dispute, created: 199 }])),
  liveRecord: fromTransaction({ ...getTx, result: { ...tx, livemode: true } }),
};
export const stripePolicy = { pageLimit: 2 };

export async function runIssuing(script: { id: string; reads: Read[] }, mode: "composite" | "batch") {
  const source = replay(script.reads);
  const tool = issuingPilot(source, stripePolicy, mode);
  const result = await callPilot(tool, { id: script.id });
  const display = reviewIssuing(stripePolicy, entry(script.id), result.structuredContent?.evidence);
  if (!display || result.isError || result.structuredContent?.answer !== (mode === "composite" ? display.answer : null)) {
    throw Error("Inconsistent Issuing evidence");
  }
  return { result, display, reads: source.verify(), bytes: Buffer.byteLength(JSON.stringify(result.content)) };
}
