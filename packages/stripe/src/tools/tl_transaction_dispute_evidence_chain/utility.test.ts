import { inspectChain } from "./collect.js";
import { expect, it } from "vitest";
import { ReadFailure, record, replay } from "../../../../runtime/test/utility/replay.js";
import { transactionDisputeEvidenceChainHandler } from "./handler.js";

const cases = [
  ["empty", "absent", "absent"],
  ["timeout", "absent", "unavailable"],
  ["linked", "linked", "linked"],
] as const;

function sourceFor(scenario: typeof cases[number][0]) {
  const base = {
    amount: 100, currency: "usd", card: "cardA", cardholder: "personA", livemode: false,
    merchant_data: { name: "Shop", category: "demo", city: "city", country: "XX" },
  };
  const dispute = {
    id: "D1", object: "issuing.dispute", created: 1700000200, status: "under_review",
    transaction: "T1", evidence: { reason: "other" }, livemode: false, amount: 100, currency: "usd",
  };
  return replay([
    { path: "/v1/issuing/transactions/T1", result: {
      ...base, object: "issuing.transaction", created: 1700000100, id: "T1", authorization: "A1", type: "capture",
    } },
    { path: "/v1/issuing/disputes", query: { transaction: "T1", limit: "10" },
      result: scenario === "timeout" ? new ReadFailure("timeout") : {
        object: "list", data: scenario === "linked" ? [dispute] : [], has_more: false,
      } },
    { path: "/v1/issuing/authorizations/A1", result: {
      ...base, object: "issuing.authorization", created: 1700000000, id: "A1",
      approved: true, status: "closed", authorization_method: "online",
    } },
  ]);
}

it.each(cases)("legacy dispute / %s", async (scenario, legacy, required) => {
  const source = sourceFor(scenario);
  const ctx = { provider: source } as unknown as Parameters<typeof transactionDisputeEvidenceChainHandler>[1];
  const { content } = await transactionDisputeEvidenceChainHandler({ transaction_id: "T1" }, ctx);
  expect(content).toContain("transaction T1 → authorization A1");
  const observed = content.includes("Dispute Status: no_dispute_found") ? "absent"
    : content.includes("dispute D1 → transaction T1") && content.includes("Chain Integrity: true")
      ? "linked" : "unknown";
  record("dispute/" + scenario, observed, legacy, required, source.verify());
});

it.each(cases)("candidate dispute / %s", async (scenario, _legacy, required) => {
  const source = sourceFor(scenario);
  const result = await inspectChain(source, { transactionId: "T1" }, new AbortController().signal);
  expect(result).toMatchObject({ state: required, transactionId: "T1", authorizationState: "matched" });
  expect(source.verify()).toBe(3);
});

const tx = { path: "/v1/issuing/transactions/T1", result: { id: "T1", authorization: "A1" } };
const detail = { path: "/v1/issuing/disputes/D1", result: { id: "D1", transaction: "T1" } };
const auth = { path: "/v1/issuing/authorizations/A1", result: { id: "A1" } };

it.each([
  [[detail, tx, auth], "linked"],
  [[{ ...detail, result: { ...detail.result, id: "D2" } }], "dispute_mismatch"],
  [[detail, { ...tx, result: { ...tx.result, id: "T2" } }], "transaction_mismatch"],
  [[detail, tx, { ...auth, result: { id: "A2" } }], "incomplete"],
  [[detail, { ...tx, result: { id: "T1", authorization: null } }], "incomplete"],
] as const)("stops traversal at unsupported links %j", async (reads, state) => {
  const source = replay([...reads]);
  expect(await inspectChain(source, { disputeId: "D1" }, new AbortController().signal)).toMatchObject({ state });
  source.verify();
});

it.each([
  [{ data: [], has_more: true }, { state: "partial", disputeIds: [] }],
  [{ data: [detail.result], has_more: true }, { state: "partial", disputeIds: ["D1"] }],
  [{ data: [detail.result, { id: "D2", transaction: "T1" }], has_more: false },
    { state: "linked", disputeIds: ["D1", "D2"] }],
  [{ data: [detail.result, detail.result], has_more: false }, { state: "dispute_mismatch" }],
  [{ data: [{ id: "D2", transaction: "T2" }], has_more: false }, { state: "dispute_mismatch" }],
] as const)("handles incomplete or multiple disputes %j", async (result, expected) => {
  const source = replay([tx, {
    path: "/v1/issuing/disputes", query: { transaction: "T1", limit: "10" }, result,
  }, auth]);
  expect(await inspectChain(source, { transactionId: "T1" }, new AbortController().signal)).toMatchObject(expected);
  expect(source.verify()).toBe(3);
});

const txWithTime = { ...tx, result: { ...tx.result, created: 20 } };
const authWithTime = { ...auth, result: { ...auth.result, created: 10 } };
const first = { path: "/v1/issuing/disputes", query: { transaction: "T1", limit: "10" },
  result: { data: [{ ...detail.result, created: 22 }], has_more: true } };
const d2 = { id: "D2", transaction: "T1", created: 25 };
it.each([
  [{ data: [d2], has_more: false }, { state: "linked", disputeIds: ["D1", "D2"], chronology: "consistent" }],
  [{ data: [{ ...d2, created: 19 }], has_more: false }, { state: "incomplete", chronology: "conflict" }],
  [{ data: [{ ...d2, transaction: "T2" }], has_more: true }, { state: "dispute_mismatch" }],
  [{ data: [detail.result], has_more: false }, { state: "dispute_mismatch" }],
  [new ReadFailure("timeout"), { state: "partial", reason: "timeout", disputeIds: ["D1"] }],
  [{ data: [d2], has_more: true }, { state: "partial", reason: "page_limit", disputeIds: ["D1", "D2"] }],
] as const)("follows only verified cursors within the host budget %j", async (result, expected) => {
  const source = replay([txWithTime, first, authWithTime, {
    path: first.path, query: { ...first.query, starting_after: "D1" }, result,
  }]);
  expect(await inspectChain(source, { transactionId: "T1" }, new AbortController().signal, 2))
    .toMatchObject({ ...expected, authorizationState: "matched" });
  expect(source.verify()).toBe(4);
});

it("flags an authorization observed after its transaction and rejects excessive budgets", async () => {
  const source = replay([detail, txWithTime, { ...auth, result: { id: "A1", created: 30 } }]);
  const signal = new AbortController().signal;
  await expect(inspectChain(source, { disputeId: "D1" }, signal, 5)).rejects.toThrow();
  expect(await inspectChain(source, { disputeId: "D1" }, signal))
    .toMatchObject({ state: "incomplete", chronology: "conflict" });
  expect(source.verify()).toBe(3);
});
