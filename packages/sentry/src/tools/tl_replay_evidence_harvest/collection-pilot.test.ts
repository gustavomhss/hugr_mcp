import { expect, it, vi } from "vitest";
import { read, review } from "./collection-pilot.js";

const host = { scopeAlias: "example", replayAlias: "toy", capturedAt: 2000 };
const args = { replayAlias: host.replayAlias };
const other = { replayAlias: "other" };
const signal = new AbortController().signal;
const complete = {
  references: { state: "complete", errorAliases: ["a", "b", "c"] },
  associations: { state: "complete", records: [
    { errorAlias: "a", outcome: "linked", issueAlias: "x" },
    { errorAlias: "b", outcome: "linked", issueAlias: "y" },
    { errorAlias: "c", outcome: "confirmed_unlinked", issueAlias: null },
  ] },
  issues: { state: "complete", records: [
    { issueAlias: "x", presence: "present", status: "resolved" },
    { issueAlias: "y", presence: "confirmed_absent", status: "unknown" },
  ] },
};
const snapshot = { ...host, basis: "supplied_replay_error_issue_associations", ...complete };
const { basis, issues, ...references } = snapshot;
const collect = (value: { snapshot: typeof snapshot }) => {
  const { basis, issues, ...first } = value.snapshot;
  const get = vi.fn().mockResolvedValueOnce(first).mockResolvedValueOnce({ ...host, issues });
  return read({ get }, host, args, signal);
};

it("recomputes the bounded comparison and excludes source notes", async () => {
  const get = vi.fn().mockResolvedValueOnce({ ...references, note: "private" }).mockResolvedValueOnce({ ...host, issues });
  const data = await read({ get }, host, args, signal);
  const query = { scopeAlias: "example", replayAlias: "toy", capturedAt: "2000" };
  expect(get.mock.calls).toEqual([["fixture:toy-references", query, signal], ["fixture:toy-issue-index", query, signal]]);
  expect(data).toEqual({ scope: host, snapshot });
  expect(review(host, args, data)?.answer).toBe(
    "toy references only: complete coverage, present 1, absent 1, unlinked 1, unknown 0");
  expect(review(host, args, { ...data, answer: "forged" })).toBeNull();
  expect(review(host, args, { ...data, snapshot: { ...snapshot, capturedAt: 3000 } })).toBeNull();
  expect(review({ ...host, capturedAt: 3000 }, args, data)).toBeNull();
  expect(review(host, other, data)).toBeNull();
});

it("retains partial and indeterminate observations", async () => {
  const partial = await collect({ snapshot: { ...snapshot, ...{ ...complete, issues: { state: "partial", records: [] } } } });
  expect(review(host, args, partial)?.answer).toBe(
    "toy references only: partial coverage, present 0, absent 0, unlinked 1, unknown 2");
  const missing = await collect({ snapshot: { ...snapshot, ...{ ...complete, associations: { state: "unavailable", records: [] } } } });
  expect(review(host, args, missing)?.answer).toBe(
    "toy references only: partial coverage, present 0, absent 0, unlinked 0, unknown 3");
});

it("rejects invalid observations, wrong scope and contradictory evidence", async () => {
  const invalid = { ...snapshot, ...{ ...complete, issues: { ...complete.issues, state: "unavailable" } } };
  expect(await collect({ snapshot: invalid })).toEqual({ scope: host, failure: "malformed" });
  expect(review(host, args, { scope: host, snapshot: invalid })).toBeNull();
  expect(await collect({ snapshot: { ...snapshot, ...other } })).toEqual({ scope: host, failure: "scope_mismatch" });
  expect(review(host, args, { scope: host, snapshot, failure: "timeout" })).toBeNull();
});

it("checks scope and cancellation before reading", async () => {
  const get = vi.fn();
  await expect(read({ get }, host, other, signal)).rejects.toThrow();
  await expect(read({ get }, host, args, AbortSignal.abort())).rejects.toThrow();
  expect(get).not.toHaveBeenCalled();
});

it.each(["timeout", "not_found", "rate_limited", "access_denied", "unavailable"])("retains %s alone", async reason => {
  const get = vi.fn().mockRejectedValue(Object.assign(Error("private"), { reason }));
  const data = await read({ get }, host, args, signal);
  expect(data).toEqual({ scope: host, failure: reason });
  expect(review(host, args, data)?.answer).toContain("unavailable:" + reason);
});

it("joins by alias despite index ordering and rejects a foreign index", async () => {
  const reversed = { ...issues, records: [...issues.records].reverse() };
  const data = await collect({ snapshot: { ...snapshot, issues: reversed } });
  expect(review(host, args, data)?.findings?.references.records).toMatchObject([
    { errorAlias: "a", classification: "linked_issue_present" }, { errorAlias: "b", classification: "linked_issue_absent" }, { errorAlias: "c" },
  ]);
  const get = vi.fn().mockResolvedValueOnce(references).mockResolvedValueOnce({ ...host, issues, ...other });
  expect(await read({ get }, host, args, signal)).toEqual({ scope: host, failure: "scope_mismatch" });
});

it("skips the issue index for unused links", async () => {
  const get = vi.fn().mockResolvedValue({ ...references, references: { state: "complete", errorAliases: ["c"] } });
  const data = await read({ get }, host, args, signal);
  expect(get).toHaveBeenCalledTimes(1);
  expect(review(host, args, data)?.answer).toContain("unlinked 1, unknown 0");
});
