import { expect, it } from "vitest";
import { ReadFailure, record, replay } from "../../../../runtime/test/utility/replay.js";
import { transactionDisputeEvidenceChainHandler } from "./handler.js";

const cases = [
  ["empty", "absent", "absent"],
  ["timeout", "absent", "unavailable"],
  ["linked", "linked", "linked"],
] as const;

it.each(cases)("legacy dispute / %s", async (scenario, legacy, required) => {
  const base = {
    amount: 100, currency: "usd", card: "cardA", cardholder: "personA", livemode: false,
    merchant_data: { name: "Shop", category: "demo", city: "city", country: "XX" },
  };
  const dispute = {
    id: "D1", object: "issuing.dispute", created: 1700000200, status: "under_review",
    transaction: "T1", evidence: { reason: "other" }, livemode: false, amount: 100, currency: "usd",
  };
  const source = replay([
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
  const ctx = { provider: source } as unknown as Parameters<typeof transactionDisputeEvidenceChainHandler>[1];
  const { content } = await transactionDisputeEvidenceChainHandler({ transaction_id: "T1" }, ctx);
  expect(content).toContain("transaction T1 → authorization A1");
  const observed = content.includes("Dispute Status: no_dispute_found") ? "absent"
    : content.includes("dispute D1 → transaction T1") && content.includes("Chain Integrity: true")
      ? "linked" : "unknown";
  record("dispute/" + scenario, observed, legacy, required, source.verify());
});
