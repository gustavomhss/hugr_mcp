import assert from "node:assert/strict";
import test from "node:test";
import { collectors } from "./aws-metrics.mjs";
import { bindTask } from "./bind.mjs";

const id = "aws-iam/policy_overprivilege_scan";
const entry = collectors[id];
const row = (Action, Effect = "Allow") => ({ Action, Effect });
const x = "demo:First", y = "demo:Second";

async function review(left, right, catalog = [x, y]) {
  const options = entry.config.parse({
    policyArn: "arn:aws:iam::123456789012:policy/demo", before: "v12345678", after: "v87654321",
    ...(catalog ? { catalog } : { reviewVersionLiterals: true }),
  });
  const reads = [];
  const answer = await entry.collect(options, {
    accountId: "123456789012",
    async aws(service, operation, { PolicyArn, VersionId }) {
      assert.deepEqual([service, operation, PolicyArn], ["iam", "get-policy-version", options.policyArn]);
      reads.push(VersionId);
      return { PolicyVersion: { VersionId, Document: { Statement: VersionId === options.before ? left : right } } };
    },
  });
  assert.deepEqual(reads, [options.before, options.after]);
  const { clauseReview, ...legacy } = answer;
  assert.ok(clauseReview);
  assert.deepEqual(entry.answer.parse(legacy), legacy);
  assert.equal(entry.answer.safeParse({ ...answer, clauseReview: { ...clauseReview, extra: true } }).success, false);
  const tool = bindTask(id, entry, { answer, kind: entry.kindFor(options), query: {}, sourceSha256: "a".repeat(64) });
  const response = await tool.invoke({}, new AbortController().signal);
  assert.deepEqual(response.structuredContent.findings.answer, answer);
  return answer;
}

test("normalized copies pair across reorder and ignored context while regrouping survives unchanged totals", async () => {
  const before = [row([x,y]), row(x), row("demo:*", "Deny")];
  const ordered = [{ ...before[2], Condition: {} }, row(x), row([y,x.toUpperCase()])];
  const same = await review(before, ordered);
  assert.deepEqual(same.clauseReview, {
    difference: "same", minimumEdits: 0, unmatchedBefore: [], unmatchedAfter: [],
    addedTerms: 0, removedTerms: 0, extraCopies: 0, fewerCopies: 0,
  });
  assert.deepEqual(same.after.ignoredContext, [1]);
  const changed = await review(before, [ordered[0], row([x,x]), row(y)]);
  assert.deepEqual(changed.clauseReview, { ...same.clauseReview, difference: "regrouped",
    minimumEdits: 2, unmatchedBefore: [1,2], unmatchedAfter: [2,3] });
  assert.ok(changed.matches.every(m => m.change === "preserved"));
});

test("duplicate clauses pair one for one and replacement costs one even with changed occurrence counts", async () => {
  const answer = await review([row(x), row(y), row(x)], [row([y,y]), row(x)]);
  assert.deepEqual(answer.clauseReview, {
    difference: "copies", minimumEdits: 2, unmatchedBefore: [2,3], unmatchedAfter: [1],
    addedTerms: 0, removedTerms: 0, extraCopies: 1, fewerCopies: 1,
  });
});

test("wildcard-only text and effect changes require no expansion, unsupported clauses retain original ordinals", async () => {
  const skipped = { NotAction: x, Effect: "Deny" };
  const answer = await review([skipped, row("demo:*")], [row(["demo:*","demo:*"], "Deny"), skipped], null);
  assert.deepEqual(answer.before.skipped, [1]);
  assert.deepEqual(answer.after.skipped, [2]);
  assert.deepEqual(answer.matches, []);
  assert.deepEqual(answer.clauseReview, {
    difference: "terms", minimumEdits: 1, unmatchedBefore: [2], unmatchedAfter: [1],
    addedTerms: 1, removedTerms: 1, extraCopies: 1, fewerCopies: 0,
  });
  assert.equal((await review([skipped], [skipped])).clauseReview.difference, "no_supported_rows");
});

test("the maximum statement and catalog sizes fit the observation even with all positions unmatched", async () => {
  const prefix = "a".repeat(48) + ":";
  const terms = Array.from({ length: 24 }, (_, i) => prefix + String(i).padStart(100, "a"));
  const version = label => Array.from({ length: 32 }, (_, i) => ({
    Effect: i % 2 ? "Deny" : "Allow", Condition: {},
    Action: ["*", ...Array.from({ length: 63 }, (_, j) =>
      prefix + (label + i + "X" + j).padStart(99, "a") + "*")],
  }));
  const { clauseReview } = await review(version("left"), version("right"), terms);
  assert.equal(clauseReview.minimumEdits, 32);
  assert.equal(clauseReview.addedTerms, 32 * 63);
  assert.equal(clauseReview.removedTerms, 32 * 63);
});
