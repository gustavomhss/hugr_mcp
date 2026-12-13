import test from "node:test";
import assert from "node:assert/strict";
import { z } from "zod";
import { analyze } from "@hugr/stripe/decision/account_capability_inspector";
import { analyze as reconcile } from "@hugr/stripe/decision/ops_charge_refund_resolver";
import { collectors } from "./stripe.mjs";
import { histories } from "./stripe.history.examples.mjs";
import { examples } from "./stripe.examples.mjs";

const id = "stripe/account_capability_inspector";
const collector = collectors[id];
const { first, second } = histories[id];
const io = (sample, history) => ({
  now: sample.now, history, get: (path, query) => sample.mock({ path, query }),
});
const run = (sample, history) => collector.collect(collector.config.parse(sample.options), io(sample, history));

test("Stripe capabilities bootstrap, compare two actual dates and roll forward with no native keys", async () => {
  let saved;
  const history = {
    previous: null,
    save(value) { saved = structuredClone(value); },
    bootstrap() { throw Error("bootstrap"); },
  };
  await assert.rejects(run(first, history), /bootstrap/);
  assert.doesNotMatch(JSON.stringify(saved), /acct_A|company|tax_id|card_payments/);
  history.previous = { at: first.now, value: saved };
  const comparison = analyze(second.query, await run(second, history));
  assert.equal(comparison.baselineAt, first.now);
  assert.equal(comparison.currentAt, second.now);
  assert.equal(comparison.requirements[0].links[0].change, "earlier");
  assert.equal(saved[0].deadline, comparison.requirements[0].links[0].currentDeadline);
  history.previous = { at: second.now, value: saved };
  const gap = analyze(second.query, await run({ ...second, now: second.now + 86400 }, history));
  assert.equal(gap.baselineAt, second.now);
  assert.equal(gap.requirements[0].links[0].change, "unchanged");
});

test("Stripe capabilities reject missing store, malformed, mismatched or non-prior records before saving", async () => {
  await assert.rejects(run(first), /inconsistent/);
  const row = { capability: "cards", coverage: "complete", deadline: null, requirements: [] };
  let writes = 0;
  for (const previous of [
    { at: first.now, value: [{ ...row, extra: true }] },
    { at: first.now, value: [{ ...row, requirements: ["company.tax_id"] }] },
    { at: first.now, value: [{ ...row, capability: "other" }] },
    { at: second.now, value: [row] },
  ]) await assert.rejects(run(second, { previous, save() { writes++; } }));
  assert.equal(writes, 0);
});

test("Stripe history selection ignores input order and excludes static mode", () => {
  const o = { ...first.options, capabilities: [...first.options.capabilities, { id: "transfers", alias: "funds" }] };
  const key = collector.historyKey(o);
  assert.deepEqual(collector.historyKey({ ...o, capabilities: [...o.capabilities].reverse() }), key);
  assert.notDeepEqual(collector.historyKey({ ...o, id: "acct_B" }), key);
  assert.notDeepEqual(collector.historyKey({ ...o, account: "other" }), key);
  assert.notDeepEqual(collector.historyKey(first.options), key);
  assert.equal(collector.historyKey(examples[id].options), null);
  assert.doesNotThrow(() => z.toJSONSchema(collector.config, { io: "input" }));
});

test("Stripe imported capability evidence cannot alter read selection", async () => {
  const { automatic, ...selection } = first.options;
  const row = { alias: "cards", previousDue: ["company.tax_id"], previousDeadline: second.now + 1000 };
  const imported = rows => ({ ...second, options: { ...selection, previousCapture: { at: first.now, rows } } });
  assert.deepEqual(collector.evidenceFields, ["previousCapture"]);
  assert.equal(collector.historyKey(imported([row]).options), null);
  assert.equal(analyze(second.query, await run(imported([row]))).requirements[0].links[0].change, "earlier");
  assert.throws(() => run(imported([{ ...row, id: "transfers" }])), z.ZodError);
  await assert.rejects(run(imported([{ ...row, alias: "other" }])));
});

test("Stripe refreshed approval ledger changes comparison without changing charge or refund reads", async () => {
  const key = "stripe/ops_charge_refund_resolver";
  const refunds = collectors[key], sample = examples[key];
  assert.deepEqual(refunds.evidenceFields, ["requests", "capturedAt"]);
  const decision = async requests => reconcile(sample.query, await refunds.collect(
    refunds.config.parse({ ...sample.options, requests }), io(sample)));
  const [request] = sample.options.requests;
  assert.equal((await decision([request])).decision, "below");
  assert.equal((await decision([{ ...request, amountMinor: 300 }])).decision, "matched");
  assert.equal((await decision([request, { ...request, state: "withdrawn" }])).decision, "unknown");
  await assert.rejects(decision([{ ...request, chargeId: "other" }]));
});
