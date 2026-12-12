import { expect, it, vi } from "vitest";
import { read, review } from "./collection-pilot.js";

const host = {
  "scopeAlias": "demo",
  "focalCardAlias": "blue",
  "capturedAt": 1700086400
};
const args = { focalCardAlias: "blue" };
const source = "fixture:stripe/card_cancellation_verifier";
const linked = { alias: "first", cardRef: { state: "known", alias: "blue" },
  createdAt: null, approved: null, status: "pending" };
const closed = { ...linked, alias: "second", status: "closed" };
const other = { ...linked, alias: "third", cardRef: { state: "known", alias: "red" } };
const data = { cardState: "complete", authorizationsState: "complete",
  card: { result: "found", returnedAlias: "blue", status: "inactive", createdAt: null },
  authorizations: [linked, closed, other] };
const snapshot = { ...host, basis: "supplied_card_authorization_evidence", ...data };
const signal = new AbortController().signal;
const collect = (input: unknown) => read({ get: async () => input }, host, args, signal);

it("recomputes from scoped observations and rejects replacement answers and identities", async () => {
  const raw = await collect({ source, snapshot, note: "private-fixture" });
  expect(JSON.stringify(raw)).not.toContain("private-fixture");
  expect(review(host, args, raw)?.answer).toBe("Supplied references only: card matched/inactive, complete selection, pending 1/2 comparable, unresolved 0, observed_pending");
  expect(review(host, args, { ...raw, answer: "forged" })).toBeNull();
  expect(review(host, args, { ...raw, source: "other" })).toBeNull();
  expect(review(host, args, { ...raw, snapshot: { ...snapshot, focalCardAlias: "different" } })).toBeNull();
  expect(review({ ...host, scopeAlias: "other" }, args, raw)).toBeNull();
  expect(review(host, { focalCardAlias: "different" }, raw)).toBeNull();
});

it("keeps partial selection limits and excludes unresolved observations", async () => {
  const raw = await collect({ source, snapshot: { ...snapshot, ...{ ...data, authorizationsState: "partial", authorizations: [closed, { ...linked, cardRef: { state: "unknown" } }] } } });
  expect(review(host, args, raw)?.answer).toBe("Supplied references only: card matched/inactive, partial selection, pending 0/1 comparable, unresolved 1, unknown");
});

it("rejects invalid projections and preserves a scope mismatch", async () => {
  const mismatch = await collect({ source, snapshot: { ...snapshot, scopeAlias: "elsewhere" } });
  expect(mismatch.state).toBe("scope_mismatch");
  const malformed = await collect({ source, snapshot: { ...snapshot, authorizations: [linked, linked] } });
  expect(malformed.state).toBe("malformed");
});

it("does not read after cancellation or on scope violations", async () => {
  const reader = { get: vi.fn() };
  await expect(read(reader, host, args, AbortSignal.abort())).rejects.toThrow();
  await expect(read(reader, host, { focalCardAlias: "different" }, signal)).rejects.toThrow();
  expect(reader.get).not.toHaveBeenCalled();
});

it("retains typed failures without exception text", async () => {
  const raw = await read({ get: async () => { throw Object.assign(Error("private"), { reason: "timeout" }); } }, host, args, signal);
  expect(review(host, args, raw)?.answer).toBe("Supplied references only: unknown (timeout)");
  expect(JSON.stringify(raw)).not.toContain("private");
});
