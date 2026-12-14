import test from "node:test";
import assert from "node:assert/strict";
import { z } from "zod";
import { analysis } from "./composition/settlement-reconciliation.mjs";
import example from "../examples/settlement-reconciliation.json" with { type: "json" };

const schema = z.strictObject(analysis.inputs);
const demo = () => structuredClone(Object.fromEntries(
  Object.entries(example.bindings).map(([k, alias]) => [k, example.sources[alias]])));

function balanced() {
  const d = demo();
  Object.assign(d.invoices.rows[0], { quotedMinor: 90, billedMinor: 90 });
  Object.assign(d.invoices.rows[1], { quotedMinor: 110, billedMinor: 110 });
  return d;
}

async function run(data) {
  const raw = await analysis.evaluate(schema.parse(data));
  const answer = analysis.output.parse(raw);
  assert.deepEqual(JSON.parse(JSON.stringify(answer)), raw);
  assert.ok(Buffer.byteLength(JSON.stringify(answer)) < 14000);
  if (answer.metrics) {
    const m = answer.metrics, d = m.differences;
    assert.equal(m.ledgerNetMinor, m.availableMinor + m.pendingMinor);
    assert.equal(m.ledgerNetMinor, m.expectedNetMinor + d.gross.signedMinor -
      d.refunds.signedMinor - d.disputes.signedMinor - d.fees.signedMinor + d.postingNet.signedMinor);
    assert.equal(m.capturedMinor, m.quotedMinor + d.pricing.signedMinor + d.capture.signedMinor);
  }
  return answer;
}

test("equal aggregate amounts conceal two opposite invoice discrepancies", async () => {
  const r = await run(demo());
  assert.equal(r.outcome, "observed");
  assert.deepEqual(r, await run(demo()));
  const m = r.metrics;
  assert.deepEqual([m.quotedMinor, m.billedMinor, m.capturedMinor, m.grossMinor], [200, 200, 200, 200]);
  assert.deepEqual(m.differences.capture, { mismatches: 2, signedMinor: 0, absoluteMinor: 20 });
  assert.deepEqual(r.anomalies.map(a => [a.kind, a.invoice, a.childRows, a.deltaMinor]),
    [["capture", 0, [0, 2], -10], ["capture", 1, [1], 10]]);
  assert.deepEqual([m.feesMinor, m.refundsMinor, m.disputesMinor, m.expectedNetMinor,
    m.ledgerNetMinor, m.availableMinor, m.pendingMinor], [6, 10, 5, 179, 179, 150, 29]);
  assert.doesNotMatch(JSON.stringify(r), /shop|invoiceA|chargeB|postC/);
});

test("split capture postings, fee credits and shuffled rows reconcile by identity", async () => {
  const data = balanced(), postings = data.ledger.rows;
  Object.assign(postings[0], { amountMinor: 50, netMinor: 48 });
  postings.push({ ...postings[0], id: "extra", amountMinor: 10, feeMinor: 1, netMinor: 9 });
  Object.assign(postings[3], { feeMinor: -1, netMinor: -9 });
  const first = await run(data);
  assert.equal(first.outcome, "not_observed");
  assert.equal(first.metrics.pending, 1);
  assert.equal(first.metrics.ledgerNetMinor, 179);
  for (const source of Object.values(data)) source.rows.reverse();
  assert.deepEqual(await run(data), first);
});

test("price, gross, deductions and individual posting net remain independently testable", async () => {
  const d = balanced();
  d.invoices.rows[0].quotedMinor -= 5;
  d.ledger.rows[0].amountMinor -= 3;
  d.ledger.rows[1].feeMinor += 2;
  d.ledger.rows[3].amountMinor -= 1;
  d.ledger.rows[4].amountMinor += 2;
  for (const p of d.ledger.rows) p.netMinor = p.amountMinor - p.feeMinor;
  d.ledger.rows[0].netMinor++;
  d.ledger.rows[3].netMinor--;
  const r = await run(d);
  assert.equal(r.outcome, "observed");
  assert.deepEqual(r.anomalies.map(a => [a.kind, a.invoice, a.charge, a.posting, a.deltaMinor]), [
    ["pricing", 0, null, null, 5], ["postingNet", 0, 0, 0, 1], ["postingNet", 0, 0, 3, -1],
    ["gross", 0, 0, null, -3], ["refunds", 0, 0, null, 1],
    ["fees", 1, 1, null, 2], ["disputes", 1, 1, null, -2],
  ]);
  assert.deepEqual(r.metrics.differences.postingNet, { mismatches: 2, signedMinor: 0, absoluteMinor: 2 });
});

test("reassigning a deduction leaves a trace at both ends even with identical ledger sums", async () => {
  const d = balanced();
  d.ledger.rows[3].chargeId = d.charges.rows[2].id;
  const r = await run(d);
  assert.deepEqual(r.metrics.differences.refunds, { mismatches: 2, signedMinor: 0, absoluteMinor: 20 });
  assert.deepEqual(r.anomalies.map(a => [a.charge, a.childRows]), [[0, [0]], [2, [2, 3]]]);
});

test("deadline inclusion, late availability and pending past due are distinct", async () => {
  const d = balanced();
  const [p, , pending] = d.ledger.rows;
  pending.dueAt = d.ledger.asOf;
  assert.equal((await run(d)).outcome, "not_observed");
  p.availableAt += 20;
  pending.dueAt--;
  const r = await run(d);
  assert.equal(r.outcome, "observed");
  assert.deepEqual([r.metrics.late, r.metrics.overdue], [1, 1]);
  assert.deepEqual(r.anomalies.map(a => [a.kind, a.posting, a.delaySeconds]), [["late", 0, 20], ["overdue", 2, 1]]);
});

for (const source of ["invoices", "charges", "ledger"]) {
  test(source + " duplicates never multiply the joined values", async () => {
    const d = balanced(), rows = d[source].rows;
    rows.push({ ...rows[0] });
    const r = await run(d);
    assert.equal(r.outcome, "inconclusive");
    assert.equal(r.metrics, null);
    assert.ok(r.gaps.some(g => g.source === source && g.reason === "duplicate" &&
      g.row === rows.length - 1 && g.relatedRow === 0));
  });
}

test("empty, incomplete and failed reads cannot certify any amounts", async () => {
  for (const coverage of ["partial", "truncated", "denied", "timeout", "rate_limited", "failed", "stale"]) {
    const d = demo();
    d.ledger.coverage = coverage;
    const r = await run(d);
    assert.equal(r.outcome, "inconclusive");
    assert.equal(r.sources.ledger.coverage, coverage);
    assert.equal(r.metrics, null);
    assert.deepEqual(r.anomalies, []);
  }
  const empty = demo();
  for (const source of Object.values(empty)) source.rows = [];
  const r = await run(empty);
  assert.equal(r.outcome, "inconclusive");
  assert.deepEqual(r.gaps.map(g => g.reason), ["empty", "empty", "empty"]);
});

test("row gaps, source mismatches and chronology fail closed", async () => {
  for (const [reason, change] of [
    ["scope", d => d.charges.account = "other"],
    ["scope", d => d.ledger.rows[1].currency = "eur"],
    ["scope", d => d.invoices.rows[0].live = true],
    ["window", d => d.ledger.asOf--],
    ["window", d => d.charges.from++],
    ["window", d => d.invoices.rows[0].issuedAt--],
    ["window", d => d.ledger.rows[1].postedAt = d.ledger.asOf + 1],
    ["chronology", d => d.charges.rows[1].capturedAt = d.invoices.from],
    ["chronology", d => d.ledger.rows[0].postedAt--],
    ["chronology", d => d.ledger.rows[1].availableAt = d.ledger.asOf + 1],
    ["chronology", d => d.ledger.rows[0].dueAt = d.ledger.from],
    ["posting_sign", d => d.ledger.rows[3].amountMinor = 10],
    ["adjustments_exceed_capture", d => d.charges.rows[0].disputedMinor = 51],
    ["open_invoice", d => d.invoices.rows[0].status = "open"],
    ["orphan", d => d.charges.rows[1].invoiceId = "absent"],
    ["orphan", d => d.ledger.rows[0].chargeId = "absent"],
    ["unresolved_key", d => d.charges.rows[0].id = "unknown"],
    ["no_capture", d => d.charges.rows.splice(1, 1)],
    ["no_gross", d => d.ledger.rows.shift()],
  ]) {
    const d = balanced();
    change(d);
    const r = await run(d);
    assert.equal(r.outcome, "inconclusive", reason);
    assert.ok(r.gaps.some(g => g.reason === reason), reason);
    assert.equal(r.metrics, null);
    assert.equal(r.currency, null);
  }
});

test("strict input rejects fractional, unsafe, unbounded and unrecognized fields", () => {
  for (const change of [
    d => d.ledger.rows[0].netMinor = 0.1,
    d => d.charges.rows[0].capturedMinor = 1e12 + 1,
    d => d.ledger.rows[0].amountMinor = -1e12 - 1,
    d => d.ledger.rows[0].feeMinor = Number.MAX_SAFE_INTEGER + 1,
    d => d.ledger.rows[0].id = "",
    d => d.ledger.rows[0].extra = "forbidden",
    d => d.ledger.rows = Array(513).fill(d.ledger.rows[0]),
    d => delete d.charges.rows[0].refundedMinor,
    d => delete d.invoices,
  ]) {
    const data = balanced();
    change(data);
    assert.equal(schema.safeParse(data).success, false);
  }
});

test("maximum tables preserve exact totals and bound both evidence samples", async () => {
  const d = demo();
  d.invoices.rows = Array.from({ length: 64 }, (_, i) => ({ ...d.invoices.rows[0], id: "i" + i }));
  d.charges.rows = Array.from({ length: 128 }, (_, i) => ({
    ...d.charges.rows[0], id: "c" + i, invoiceId: "i" + (i % 64),
  }));
  d.ledger.rows = Array.from({ length: 512 }, (_, i) => ({
    ...d.ledger.rows[0], id: "p" + i, chargeId: "c" + (i < 128 ? i : 0),
    amountMinor: 1e12, feeMinor: -1e12, netMinor: -1e12,
  }));
  const r = await run(d);
  assert.equal(r.metrics.grossMinor, 512e12);
  assert.equal(r.metrics.differences.postingNet.signedMinor, -1536e12);
  assert.equal(r.anomalies.length, 16);
  assert.ok(r.anomalies.some(a => a.kind === "gross" && a.omittedChildren === 377));
  assert.equal(r.omittedAnomalies, 64 + 128 * 3 + 512 - 16);
  for (const p of d.ledger.rows) p.id = "same";
  const bad = await run(d);
  assert.equal(bad.gaps.length, 16);
  assert.equal(bad.omittedGaps, 511 - 16);
});
