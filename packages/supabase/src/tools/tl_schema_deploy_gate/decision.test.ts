import { expect, it } from "vitest";
import { analyze, input, source } from "./decision.js";

const query = { revision: "v9", environment: "stage" };
const digest = (char: string) => ({ basis: "bytes" as const, sha256: char.repeat(64) });
const files = ["A", "B", "C"].map(id => ({ id, hash: digest(id.toLowerCase()) }));
const records = files.map(f => ({ ...f, state: "applied" as const }));
function dataset() {
  return source.parse({
    manifest: { revision: "v9", coverage: "complete", files },
    history: { environment: "stage", capturedAt: 1700000000, coverage: "complete", records },
  });
}

it("separates application evidence from comparable content in manifest order", () => {
  const d = dataset();
  d.history.records[1]!.hash = digest("d");
  d.history.records[2]!.hash = null;
  d.history.records.reverse();
  const result = analyze(query, d);
  expect(result).toMatchObject({
    result: "divergence", coverage: "partial", applied: 3, matching: 1,
    appliedPrefix: 3, verifiedPrefix: 1, firstObservedMismatch: "B",
    plan: [{ id: "A", content: "match" }, { id: "B", content: "mismatch" },
      { id: "C", content: "missing_history_hash" }],
  });
});

it("treats omissions as unknown even in complete history and preserves explicit gaps", () => {
  const d = dataset();
  d.history.records.splice(0, 1);
  expect(analyze(query, d)).toMatchObject({ result: "inconclusive", appliedPrefix: 0, coverage: "partial" });
  d.history.records[0] = { id: "B", state: "confirmed_not_applied", hash: null };
  expect(analyze(query, d)).toMatchObject({
    result: "divergence", applied: 1, verifiedPrefix: 0,
    plan: [{ application: "unknown" }, { application: "confirmed_not_applied" },
      { application: "applied", afterGap: true, afterUnknown: true }],
  });
});

it("confirms extra applications only against a complete manifest", () => {
  const d = dataset();
  d.manifest.files.shift();
  expect(analyze(query, d)).toMatchObject({ extras: ["A"], result: "divergence", applied: 2 });
  d.manifest.coverage = "partial";
  expect(analyze(query, d)).toMatchObject({
    result: "inconclusive", extras: [], unresolvedExtras: ["A"], appliedPrefix: null, verifiedPrefix: null,
  });
});

it("keeps incompatible hashes and missing plan evidence out of verified counts", () => {
  const d = dataset();
  d.history.records[0]!.hash!.basis = "lf";
  d.manifest.files[1]!.hash = null;
  d.manifest.files[2]!.hash = d.history.records[2]!.hash = null;
  expect(analyze(query, d)).toMatchObject({
    result: "inconclusive", matching: 0, verifiedPrefix: 0, firstObservedMismatch: null,
    plan: [{ content: "different_basis" }, { content: "missing_manifest_hash" }, { content: "missing_both_hashes" }],
  });
});

it("never chooses between contradictory or duplicate identities", () => {
  const d = dataset();
  d.history.records.push({ id: "B", state: "confirmed_not_applied", hash: null });
  d.manifest.files.push(files[0]!);
  d.history.records[2]!.state = "confirmed_not_applied";
  expect(analyze(query, d)).toMatchObject({
    result: "inconclusive", conflicts: ["A", "B", "C"], applied: null, verifiedPrefix: null, plan: [],
  });
});

it("rejects wrong targets, malformed hashes and extra selector fields", () => {
  const d = dataset();
  expect(() => analyze({ ...query, revision: "v8" }, d)).toThrow(/scope/);
  expect(() => analyze({ ...query, environment: "other" }, d)).toThrow(/scope/);
  expect(input.safeParse({ ...query, files }).success).toBe(false);
  d.history.records[0]!.hash!.sha256 = "a".repeat(63);
  expect(() => analyze(query, d)).toThrow();
});

it("limits alignment to complete nonempty evidence and handles the size boundary", () => {
  const d = dataset();
  d.manifest.files = [];
  d.history.records = [];
  expect(analyze(query, d).result).toBe("inconclusive");
  for (let i = 0; i < 24; i++) {
    const f = { id: String(i).padStart(40, "x"), hash: digest("0") };
    d.manifest.files.push(f);
    d.history.records.unshift({ ...f, state: "applied" });
  }
  const result = analyze(query, d);
  expect(result).toMatchObject({ result: "aligned", appliedPrefix: 24, verifiedPrefix: 24, matching: 24 });
  expect(JSON.stringify({ query, data: d, answer: result }).length).toBeLessThan(20000);
  d.history.coverage = "partial";
  expect(analyze(query, d).result).toBe("inconclusive");
  d.history.records.push(records[0]!);
  expect(source.safeParse(d).success).toBe(false);
  d.history.records.pop();
  d.manifest.files.push(files[0]!);
  expect(source.safeParse(d).success).toBe(false);
});

it("separates a confirmed pending tail from a broken prefix and avoids chasing evidence past a barrier", () => {
  const d = dataset();
  d.history.records.splice(1);
  d.history.confirmedAbsent = ["B", "C"];
  expect(analyze(query, d).prefixReview).toEqual({
    possiblePrefix: 1, firstBarrier: "B", evidenceNeeded: [], appliedBeyondBarrier: [], verifiedPendingTail: ["B", "C"],
  });
  d.history.records[0]!.hash = null;
  d.history.confirmedAbsent = ["B"];
  d.history.records.push({ id: "C", state: "applied", hash: null });
  expect(analyze(query, d).prefixReview).toEqual({
    possiblePrefix: 1, firstBarrier: "B", evidenceNeeded: ["A"], appliedBeyondBarrier: ["C"], verifiedPendingTail: null,
  });
  d.history.records.reverse();
  d.manifest.coverage = "partial";
  expect(analyze(query, d).prefixReview).toBeNull();
});
