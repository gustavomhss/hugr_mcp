import { expect, it } from "vitest";
import { ReadFailure, replay, type Read } from "../../../../runtime/test/utility/replay.js";
import { restIssuingReader, reviewIssuing } from "./rest.js";

const prefix = "/v1/issuing/";
const transaction = { transactionId: "ipi_T1" }, dispute = { disputeId: "idp_D1" };
const policy = { pageLimit: 2 };
const d = { object: "issuing.dispute", livemode: false, id: "idp_D1", transaction: "ipi_T1",
  created: 30, evidence: { reason: "private" } };
const t = { object: "issuing.transaction", livemode: false, id: "ipi_T1", authorization: "iauth_A1",
  dispute: "idp_D1", created: 20, metadata: { extra: "private" } };
const a = { object: "issuing.authorization", livemode: false, id: "iauth_A1", created: 10,
  transactions: [t, { ...t, id: "ipi_private" }] };
const detail = { path: prefix + "disputes/idp_D1", result: d };
const tx = { path: prefix + "transactions/ipi_T1", result: t };
const auth = { path: prefix + "authorizations/iauth_A1", result: a };
const url = prefix + "disputes";
const list = { object: "list", url, data: [d], has_more: false };
const first = { path: url, query: { transaction: t.id, limit: "10" }, result: { ...list, has_more: true } };
const second = { path: url, query: { ...first.query, starting_after: d.id },
  result: { ...list, data: [{ ...d, id: "idp_D2", created: 25 }] } };
const signal = new AbortController().signal;

async function run(reads: Read[], input: unknown = transaction, pageLimit = 2) {
  const source = replay(reads);
  const e = await restIssuingReader(source, { pageLimit })(input, signal);
  expect(source.verify()).toBe(reads.length);
  const json = JSON.stringify(e);
  expect(json).not.toContain("private");
  const review = reviewIssuing({ pageLimit }, input, JSON.parse(json));
  expect(review).not.toBeNull();
  return { e, review };
}

it("validates exact reverse links for a selected dispute without a list request", async () => {
  const { review, e } = await run([detail, tx, auth], dispute);
  expect(review).toEqual({ answer: "LINKED", chronology: "consistent", disputeIds: [d.id] });
  expect(e.pages).toEqual([]);
  expect(reviewIssuing(policy, transaction, e)).toBeNull();
  expect(reviewIssuing(policy, dispute, { ...e, extra: "private" })).toBeNull();
  expect(reviewIssuing(policy, dispute, { ...e, authorization: null })).toBeNull();
});

it("follows the final ID and keeps all disputes, rejecting transcripts with a different scope or traversal", async () => {
  const { review, e } = await run([tx, auth, first, second]);
  expect(review).toEqual({ answer: "LINKED", chronology: "consistent", disputeIds: [d.id, "idp_D2"] });
  expect(reviewIssuing({ pageLimit: 3 }, transaction, e)).toBeNull();
  expect(reviewIssuing(policy, { transactionId: "ipi_T2" }, e)).toBeNull();
  for (const pages of [[], [e.pages[0]], e.pages.slice().reverse(), [e.pages[0], e.pages[0]]]) {
    expect(reviewIssuing(policy, transaction, { ...e, pages })).toBeNull();
  }
});

it.each([
  [{ ...list, data: [] }, "UNKNOWN/conflict"],
  [{ ...list, data: [], has_more: true }, "UNKNOWN/partial"],
  [{ ...list, data: [{ ...d, transaction: "ipi_T2" }] }, "UNKNOWN/conflict"],
  [{ ...list, data: [d, d] }, "UNKNOWN/conflict"],
  [{ ...list, data: [{ ...d, created: 19 }] }, "UNKNOWN/chronology"],
  [{ ...list, data: [{ ...d, created: undefined }] }, "UNKNOWN/incomplete"],
  [{ ...list, data: Array(11).fill(d) }, "UNKNOWN/unavailable"],
  [{ ...list, url: "/v1/disputes" }, "UNKNOWN/unavailable"],
  [{ ...list, has_more: null }, "UNKNOWN/unavailable"],
  [new ReadFailure("not_found"), "UNKNOWN/unavailable"],
  [new ReadFailure("timeout"), "UNKNOWN/unavailable"],
] as const)("classifies a filtered page without losing authorization evidence %#", async (result, answer) => {
  const { review, e } = await run([tx, auth, { ...first, result }]);
  expect(review?.answer).toBe(answer);
  expect(e.authorization).toMatchObject({ state: "observed", value: { id: a.id } });
});

it("confirms only a complete empty list with null dispute and never looks up a null authorization", async () => {
  const noRefs = { ...tx, result: { ...t, authorization: null, dispute: null } };
  expect((await run([noRefs, { ...first, result: { ...list, data: [] } }])).review?.answer).toBe("ABSENT");
  expect((await run([noRefs, { ...first, result: list }])).review?.answer).toBe("UNKNOWN/conflict");
  expect((await run([detail, { ...tx, result: { ...t, authorization: null } }], dispute))
    .review?.answer).toBe("UNKNOWN/incomplete");
});

it.each([
  [{ ...a, id: "iauth_A2" }, "UNKNOWN/conflict"],
  [{ ...a, transactions: [] }, "UNKNOWN/conflict"],
  [{ ...a, transactions: [t, t] }, "UNKNOWN/conflict"],
  [{ ...a, transactions: [{ ...t, authorization: "iauth_A2" }] }, "UNKNOWN/conflict"],
  [{ ...a, transactions: undefined }, "UNKNOWN/incomplete"],
  [{ ...a, created: 21 }, "UNKNOWN/chronology"],
  [{ ...a, livemode: true }, "UNKNOWN/incomplete"],
  [new ReadFailure("timeout"), "UNKNOWN/incomplete"],
] as const)("checks authorization and its embedded transaction %#", async (result, expected) => {
  expect((await run([detail, tx, { ...auth, result }], dispute)).review?.answer).toBe(expected);
});

it.each([
  { ...a, id: "iauth_A2" }, { ...a, transactions: [] }, { ...a, transactions: [{ ...t, dispute: null }] },
])("does not list disputes after contradictory authorization evidence %#", async result => {
  const { review, e } = await run([tx, { ...auth, result }]);
  expect(review?.answer).toBe("UNKNOWN/conflict");
  expect(e.pages).toEqual([]);
  const pages = [{ state: "observed", value: { ...list, data: [] } }];
  expect(reviewIssuing(policy, transaction, { ...e, pages })).toBeNull();
});

it("stops before authorization if the transaction points to a different dispute", async () => {
  const { review, e } = await run([detail, { ...tx, result: { ...t, dispute: "idp_D2" } }], dispute);
  expect(review).toEqual({ answer: "UNKNOWN/conflict", reason: "dispute" });
  expect(e.authorization).toBeNull();
});

it("stops at malformed or wrong point identities and refuses live-mode responses", async () => {
  expect((await run([{ ...detail, result: { ...d, id: "idp_D2" } }], dispute)).review?.answer).toBe("UNKNOWN/conflict");
  expect((await run([detail, { ...tx, result: { ...t, id: "ipi_T2" } }], dispute)).review?.answer).toBe("UNKNOWN/conflict");
  for (const result of [{ ...t, livemode: true }, { ...t, object: "charge" }, { ...t, authorization: "../private" }]) {
    expect((await run([{ ...tx, result }])).review).toEqual({ answer: "UNKNOWN/unavailable", reason: "malformed" });
  }
});

it("keeps prior IDs without claiming coverage if an advertised continuation is empty", async () => {
  const { review } = await run([tx, auth, first, { ...second, result: { ...list, data: [] } }]);
  expect(review).toEqual({ answer: "UNKNOWN/partial", reason: "empty_continuation",
    disputeIds: [d.id], chronology: "unknown" });
});

it("retains verified pages when the next read fails, repeats or exceeds the host budget", async () => {
  expect((await run([tx, auth, first], transaction, 1)).review)
    .toMatchObject({ answer: "UNKNOWN/partial", reason: "page_limit", disputeIds: [d.id] });
  for (const reason of ["rate_limited", "access_denied", "timeout"]) {
    const reader = { get: async (path: string, query: Record<string, string>) => {
      if (query.starting_after) throw Object.assign(new Error("private"), { reason });
      return path === tx.path ? t : path === auth.path ? a : first.result;
    } };
    const e = await restIssuingReader(reader, policy)(transaction, signal);
    expect(JSON.stringify(e)).not.toContain("private");
    expect(reviewIssuing(policy, transaction, e)).toMatchObject({ answer: "UNKNOWN/partial", reason, disputeIds: [d.id] });
  }
  expect((await run([tx, auth, first, { ...second, result: first.result }])).review)
    .toEqual({ answer: "UNKNOWN/conflict", reason: "duplicate" });
});

it("rejects invalid request choices, page budgets or cancellation before the first read", async () => {
  const source = replay([]);
  for (const pageLimit of [0, 1.5, 5]) expect(() => restIssuingReader(source, { pageLimit })).toThrow();
  const read = restIssuingReader(source, policy);
  for (const input of [{}, { ...transaction, ...dispute }, { ...transaction, pageLimit: 4 },
    { disputeId: "idp_A/../B" }, { transactionId: "iauth_A1" }]) await expect(read(input, signal)).rejects.toThrow();
  await expect(read(transaction, AbortSignal.abort())).rejects.toThrow();
  expect(source.verify()).toBe(0);
});
