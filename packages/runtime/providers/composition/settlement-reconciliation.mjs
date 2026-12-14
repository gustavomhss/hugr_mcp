import { oneToMany } from "./operators.mjs";
import { z } from "zod";

// All amounts are integer minor units. Even 512 rows * three signed terms
// * 10^12 per term stay below Number.MAX_SAFE_INTEGER.
const unsigned = z.int().min(0).max(1e12);
const signed = z.int().min(-1e12).max(1e12);
const time = z.int().min(0).max(4102444799);
const alias = z.string().regex(/^[A-Za-z][A-Za-z0-9_-]{0,63}$/);
const dimensions = { account: alias, currency: z.string().regex(/^[a-z]{3}$/), live: z.boolean() };
const identity = { ...dimensions, id: alias };
const coverage = z.enum(["complete", "partial", "truncated", "denied", "timeout", "rate_limited", "failed", "stale"]);
const source = (fields, limit) => z.strictObject({
  ...dimensions, from: time, asOf: time, coverage,
  rows: z.array(z.strictObject({ ...identity, ...fields })).max(limit),
});
const inputs = {
  invoices: source({
    issuedAt: time, status: z.enum(["closed", "open"]), quotedMinor: unsigned, billedMinor: unsigned,
  }, 64),
  charges: source({
    invoiceId: alias, capturedAt: time, capturedMinor: unsigned.positive(), feeMinor: unsigned,
    refundedMinor: unsigned, disputedMinor: unsigned,
  }, 128),
  ledger: source({
    chargeId: alias, kind: z.enum(["capture", "refund", "dispute"]),
    postedAt: time, dueAt: time, availableAt: time.nullable(),
    amountMinor: signed, feeMinor: signed, netMinor: signed,
  }, 512),
};

const categories = ["pricing", "capture", "gross", "fees", "refunds", "disputes", "postingNet"];
const count = z.int().nonnegative();
const role = z.enum(["invoices", "charges", "ledger"]);
const gap = z.strictObject({
  source: role, row: count.nullable(), relatedRow: count.nullable(),
  reason: z.enum(["empty", "coverage", "scope", "window", "unresolved_key", "duplicate",
    "open_invoice", "no_capture", "no_gross", "orphan", "chronology", "adjustments_exceed_capture", "posting_sign"]),
});
const delta = z.strictObject({ mismatches: count, signedMinor: z.int(), absoluteMinor: count });
const finding = z.strictObject({
  kind: z.enum([...categories, "late", "overdue"]),
  invoice: count, charge: count.nullable(), posting: count.nullable(),
  childRows: z.array(count).max(8), omittedChildren: count,
  deltaMinor: z.int().nullable(), delaySeconds: count.nullable(),
});
const metrics = z.strictObject({
  quotedMinor: count, billedMinor: count, capturedMinor: count, expectedFeesMinor: count,
  expectedRefundsMinor: count, expectedDisputesMinor: count, expectedNetMinor: z.int(),
  grossMinor: count, feesMinor: z.int(), refundsMinor: count, disputesMinor: count,
  ledgerNetMinor: z.int(), availableMinor: z.int(), pendingMinor: z.int(),
  pending: count, late: count, overdue: count,
  differences: z.strictObject(Object.fromEntries(categories.map(key => [key, delta]))),
});
const sampleLimit = 16;
const output = z.strictObject({
  outcome: z.enum(["observed", "not_observed", "inconclusive"]),
  sources: z.strictObject(Object.fromEntries(Object.keys(inputs).map(key =>
    [key, z.strictObject({ coverage, rows: count })]))),
  currency: dimensions.currency.nullable(), from: time.nullable(), asOf: time.nullable(),
  gaps: z.array(gap).max(sampleLimit), omittedGaps: count,
  metrics: metrics.nullable(), anomalies: z.array(finding).max(sampleLimit), omittedAnomalies: count,
  limitations: z.array(z.string().max(200)).max(4),
});

const unresolved = /^(unknown|unavailable|missing|unmapped|none|null|undefined|inconclusive|conflicting_evidence)$/i;

// Keep an example of each problem before filling remaining slots in source order.
function sample(rows, key) {
  if (rows.length <= sampleLimit) return rows;
  const first = new Map();
  for (const row of rows) if (!first.has(row[key])) first.set(row[key], row);
  const selected = new Set(first.values());
  for (const row of rows) {
    if (selected.size >= sampleLimit) break;
    selected.add(row);
  }
  return rows.filter(row => selected.has(row)).slice(0, sampleLimit);
}

function validateScope(data, report) {
  const { from, asOf } = data.invoices;
  const sameScope = item => Object.keys(dimensions).every(k => item[k] === data.invoices[k]);
  const indexes = {};
  for (const [name, source] of Object.entries(data)) {
    if (source.coverage !== "complete") report(name, "coverage");
    if (!sameScope(source) || unresolved.test(source.account)) report(name, "scope");
    if (source.from !== from || source.asOf !== asOf || from > asOf) report(name, "window");
    if (!source.rows.length) report(name, "empty");
    const index = indexes[name] = new Map();
    const timestamp = { invoices: "issuedAt", charges: "capturedAt", ledger: "postedAt" }[name];
    for (const [i, row] of source.rows.entries()) {
      if (!sameScope(row)) report(name, "scope", i);
      if (row[timestamp] < from || row[timestamp] > asOf) report(name, "window", i);
      if (unresolved.test(row.id)) report(name, "unresolved_key", i);
      if (index.has(row.id)) report(name, "duplicate", i, index.get(row.id));
      else index.set(row.id, i);
    }
  }
  return indexes;
}

function reconcile(invoices, charges, ledger, byInvoice, byCharge, asOf, anomalies) {
  const totals = {
    quotedMinor: 0, billedMinor: 0, capturedMinor: 0, expectedFeesMinor: 0,
    expectedRefundsMinor: 0, expectedDisputesMinor: 0, expectedNetMinor: 0,
    grossMinor: 0, feesMinor: 0, refundsMinor: 0, disputesMinor: 0,
    ledgerNetMinor: 0, availableMinor: 0, pendingMinor: 0, pending: 0, late: 0, overdue: 0,
    differences: Object.fromEntries(categories.map(k => [k, { mismatches: 0, signedMinor: 0, absoluteMinor: 0 }])),
  };
  for (const [invoice, bill] of invoices.entries()) {
    function compare(kind, value, charge = null, children = [], posting = null) {
      if (value === 0) return;
      const d = totals.differences[kind];
      d.mismatches++;
      d.signedMinor += value;
      d.absoluteMinor += Math.abs(value);
      anomalies.push({ kind, invoice, charge, posting, deltaMinor: value, delaySeconds: null,
        childRows: children.slice(0, 8), omittedChildren: Math.max(0, children.length - 8) });
    }
    const payments = byInvoice.get(invoice);
    totals.quotedMinor += bill.quotedMinor;
    totals.billedMinor += bill.billedMinor;
    compare("pricing", bill.billedMinor - bill.quotedMinor);
    compare("capture", payments.reduce((sum, i) => sum + charges[i].capturedMinor, 0) - bill.billedMinor, null, payments);

    for (const charge of payments) {
      const payment = charges[charge];
      const postings = byCharge.get(charge);
      totals.capturedMinor += payment.capturedMinor;
      totals.expectedFeesMinor += payment.feeMinor;
      totals.expectedRefundsMinor += payment.refundedMinor;
      totals.expectedDisputesMinor += payment.disputedMinor;
      let gross = 0, fees = 0, refunds = 0, disputes = 0;
      for (const posting of postings) {
        const p = ledger[posting];
        if (p.kind === "capture") gross += p.amountMinor;
        if (p.kind === "refund") refunds -= p.amountMinor;
        if (p.kind === "dispute") disputes -= p.amountMinor;
        fees += p.feeMinor;
        compare("postingNet", p.netMinor - (p.amountMinor - p.feeMinor), charge, [], posting);
        totals.ledgerNetMinor += p.netMinor;
        if (p.availableAt === null) {
          totals.pending++;
          totals.pendingMinor += p.netMinor;
        } else totals.availableMinor += p.netMinor;
        const delaySeconds = (p.availableAt ?? asOf) - p.dueAt;
        if (delaySeconds > 0) {
          const kind = p.availableAt === null ? "overdue" : "late";
          totals[kind]++;
          anomalies.push({ kind, invoice, charge, posting, delaySeconds, deltaMinor: null,
            childRows: [], omittedChildren: 0 });
        }
      }
      totals.grossMinor += gross;
      totals.feesMinor += fees;
      totals.refundsMinor += refunds;
      totals.disputesMinor += disputes;
      compare("gross", gross - payment.capturedMinor, charge, postings);
      compare("fees", fees - payment.feeMinor, charge, postings);
      compare("refunds", refunds - payment.refundedMinor, charge, postings);
      compare("disputes", disputes - payment.disputedMinor, charge, postings);
    }
  }
  totals.expectedNetMinor = totals.capturedMinor - totals.expectedFeesMinor -
    totals.expectedRefundsMinor - totals.expectedDisputesMinor;
  return totals;
}

async function evaluate(data) {
  const gaps = [], anomalies = [];
  const report = (source, reason, row = null, relatedRow = null) => gaps.push({ source, reason, row, relatedRow });
  const indexes = validateScope(data, report);
  const { from, asOf, currency } = data.invoices;
  const invoices = data.invoices.rows, charges = data.charges.rows, ledger = data.ledger.rows;
  const byInvoice = oneToMany(indexes.invoices, charges, "invoiceId", "charges", report);
  const byCharge = oneToMany(indexes.charges, ledger, "chargeId", "ledger", report);

  for (const [i, row] of invoices.entries()) {
    if (row.status !== "closed") report("invoices", "open_invoice", i);
    if (!byInvoice.has(i)) report("invoices", "no_capture", i);
  }
  for (const [i, row] of charges.entries()) {
    const parent = indexes.invoices.get(row.invoiceId);
    if (parent !== undefined && row.capturedAt < invoices[parent].issuedAt) report("charges", "chronology", i, parent);
    if (row.refundedMinor + row.disputedMinor > row.capturedMinor) report("charges", "adjustments_exceed_capture", i);
    if (!byCharge.get(i)?.some(j => ledger[j].kind === "capture")) report("charges", "no_gross", i);
  }
  for (const [i, row] of ledger.entries()) {
    const parent = indexes.charges.get(row.chargeId);
    if (parent !== undefined && row.postedAt < charges[parent].capturedAt) report("ledger", "chronology", i, parent);
    if (row.dueAt < row.postedAt || row.availableAt !== null && (row.availableAt < row.postedAt || row.availableAt > asOf))
      report("ledger", "chronology", i);
    if (row.kind === "capture" ? row.amountMinor <= 0 : row.amountMinor >= 0) report("ledger", "posting_sign", i);
  }

  const result = gaps.length ? null : reconcile(invoices, charges, ledger, byInvoice, byCharge, asOf, anomalies);
  return {
    outcome: !result ? "inconclusive" : anomalies.length ? "observed" : "not_observed",
    sources: Object.fromEntries(Object.entries(data).map(([key, { coverage, rows }]) =>
      [key, { coverage, rows: rows.length }])),
    currency: result ? currency : null, from: result ? from : null, asOf: result ? asOf : null,
    gaps: sample(gaps, "reason"), omittedGaps: Math.max(0, gaps.length - sampleLimit),
    metrics: result, anomalies: sample(anomalies, "kind"), omittedAnomalies: Math.max(0, anomalies.length - sampleLimit),
    limitations: [
      "Host-supplied links, independent quotes, deadlines and complete coverage are assumed.",
      "One account, mode and currency. Only closed invoices, successful captures and final disjoint deductions qualify.",
      "Availability is ledger evidence only. Pending amounts can still change. Bank payout and recognized revenue are outside scope.",
    ],
  };
}

export const analysis = {
  id: "settlement_reconciliation",
  question: "Did any invoice, capture or ledger amount disagree, or did a posting miss its availability deadline?",
  scope: "One authorized account, mode, currency and closed invoice cohort through a shared cutoff.",
  inputs, output, evaluate,
};
