import { test } from "node:test";
import assert from "node:assert/strict";
import { collectors } from "./stripe.mjs";
import { tasks } from "./stripe.examples.mjs";
import { collectors as sources } from "../stripe.mjs";
import { examples } from "../stripe.examples.mjs";
import { CollectionFailure } from "../transport.mjs";
import { analyze } from "@hugr/stripe/decision/cancellation_spike_analysis";
import { collectTask, bindTask } from "./bind.mjs";

const now = 1700000000, money = { live: false, currency: "usd" };
const list = (url, data, has_more = false) => ({
  body: { object: "list", url, data: data.map(r => ({ livemode: false, ...r })), has_more },
});
async function run(name, options, get, history, at = now) {
  const id = "stripe/" + name, entry = collectors[id];
  options = entry.config.parse(options);
  const kind = entry.kindFor?.(options) ?? entry.kind;
  const data = await collectTask({ id, entry, kind, options, connection: {} }, { now: at, get, history });
  bindTask(id, entry, JSON.parse(JSON.stringify(data)));
  return data.answer;
}

test("Common brands renormalize only the overlapping volume", async () => {
  const name = "authorization_pattern_analysis", t = tasks["stripe/" + name];
  const audit = brand => run(name, t.options, (path, query) => {
    const offset = query.starting_after ? Number(query.starting_after.slice(3)) + 1 : 0;
    return list(path, Array.from({ length: 50 }, (_, i) => {
      const index = offset + i, recent = index >= 100;
      return { id: "ch_" + index, object: "charge", currency: "usd", created: now - (recent ? 10 : 120),
        payment_method_details: { type: "card", card: { brand: recent ? brand : index < 90 ? "visa" : "amex" } },
        outcome: { network_status: index % 100 < (recent ? 20 : 9) ? "declined_by_network" : "approved_by_network" } };
    }), offset < 150);
  });
  const a = await audit("visa");
  assert.equal(a.recentAtBaselineWeights, null);
  assert.deepEqual(a.commonBrands, { baselineCoverage: 0.9, recentCoverage: 1, baselineRate: 0.1,
    recentAtBaselineWeights: 0.2, deltaPercentagePoints: 10 });
  assert.equal((await audit("discover")).commonBrands.deltaPercentagePoints, null);
});

test("Boundary movement hypotheses preserve both signed discrepancies", async () => {
  const name = "balance_fund_flow_reconciliation", o = structuredClone(tasks["stripe/" + name].options);
  const at = o.checkpoints[0].at;
  o.entries[0].netMinor = 5;
  o.entries.push({ entry: "middle", netMinor: 15, at: at - 50 });
  const a = await run(name, o);
  assert.deepEqual(a.intervals.map(i => i.differenceMinor), [-5, 5]);
  assert.deepEqual(a.boundaryHypotheses, [{ entry: "E1", at, nextAt: now, netMinor: 5 }]);
  o.entries[0].at--;
  assert.deepEqual((await run(name, o)).boundaryHypotheses, []);
  o.entries[0].at++;
  o.entries[1].netMinor++;
  assert.deepEqual((await run(name, o)).boundaryHypotheses, []);
});

test("Opening price cohorts distinguish migration from cancellation and reject overlaps", async () => {
  const id = "stripe/cancellation_spike_analysis", t = examples[id], c = sources[id];
  const base = (await t.mock({ path: "/v1/subscriptions", query: { status: "all", price: "price_A" } })).body.data[0];
  const subs = [], rows = [];
  for (let i = 0; i < 10; i++) {
    const sub = structuredClone(base);
    sub.id = sub.items.data[0].subscription = "sub_" + i;
    const migrated = i >= 8;
    if (i > 0) Object.assign(sub, { status: "active", ended_at: null });
    rows.push({ subscription: sub.id, price: "price_A", from: sub.start_date, until: migrated ? now - 12 : sub.ended_at });
    if (migrated) {
      sub.items.data[0].price.id = "price_B";
      rows.push({ subscription: sub.id, price: "price_B", from: now - 12, until: null });
    }
    subs.push(sub);
  }
  const audit = async () => {
    const o = c.config.parse({ account: "shop", live: false, price: "price_A", plan: "basic",
      additionalPrices: ["price_B"], priceHistory: { through: now, coverage: "complete", rows } });
    const data = await c.collect(o, { now, get(path, q) {
      assert.equal(path, "/v1/subscriptions");
      assert.equal(q.status, "all");
      return list(path, subs.filter(s => s.items.data[0].price.id === q.price));
    } });
    assert.doesNotMatch(JSON.stringify(data), /sub_|price_/);
    return analyze(t.query, JSON.parse(JSON.stringify(data)));
  };
  const a = await audit();
  assert.deepEqual([a.baseline.cancellations, a.baseline.population, a.recent.cancellations, a.recent.population], [0,10,1,8]);
  assert.deepEqual(a.migrations, { intoPlan: 0, outOfPlan: 2 });
  rows.at(-1).from--;
  assert.deepEqual((await audit()).issues, ["conflicting_history"]);
  rows.at(-1).from += 2;
  assert.equal((await audit()).decision, "unknown");
  rows.at(-1).price = "price_C";
  await assert.rejects(audit());
});

test("Pending authorization totals separate unknown timing and missing amounts", async () => {
  const name = "card_cancellation_verifier", t = tasks["stripe/" + name];
  const amounts = [500,800,200,900];
  const audit = async () => run(name, t.options, async (path, query) => {
    const base = (await t.mock({ path, query })).body.data[0];
    return list(path, [-1,1,0,2].map((delta, i) => ({ ...base, id: "iauth_" + i,
      created: t.options.history[0].at + delta, amount: amounts[i], status: i === 3 ? "closed" : "pending" })));
  });
  const a = await audit();
  assert.deepEqual(Object.values(a.pendingAmounts).map(r => r.knownMinor), [500,800,200,0]);
  assert.equal(a.notPending, 1);
  amounts[1] = null;
  assert.deepEqual((await audit()).pendingAmounts.after, { knownMinor: 0, missingAmounts: 1 });
  amounts[1] = -5;
  await assert.rejects(audit());
});

test("Dispute coverage counts missing histories without imputing their value", async () => {
  const name = "dispute_portfolio_review", o = structuredClone(tasks["stripe/" + name].options);
  o.revisions.push({ ...o.revisions[0], dispute: "du_C", amountMinor: 20 });
  const audit = () => run(name, o, path => list(path, [..."ABCDEFGHIJK"].map(id => ({
    object: "dispute", id: "du_" + id, currency: id === "K" ? "eur" : "usd", created: now - 800, amount: 999, status: "won",
  }))));
  const a = await audit();
  assert.deepEqual(a.coverage, { selected: 10, decided: 2, decidedShare: 0.2, open: 1, noHistory: 7, conflict: 0, other: 0 });
  assert.deepEqual([a.lossShare,a.decidedMinor,a.openMinor], [0.6,100,20]);
  assert.equal(a.decisions[3].amountMinor, null);
  o.revisions = [];
  assert.equal((await audit()).lossShare, null);
});

test("Review lead includes the exact minimum and excludes simultaneous warnings", async () => {
  const audit = minimumReviewSeconds => run("fraud_coverage_gap_analysis",
    { ...money, since: now - 1000, minimumReviewSeconds }, (path, q) => {
      if (path === "/v1/disputes") return list(path, [5,600,0].map(n => ({ object: "dispute",
        id: "du_" + n, charge: "ch_" + n, currency: "usd", created: now })));
      return list(path, [{ object: "radar.early_fraud_warning", id: "issfr_A",
        charge: q.charge, created: now - Number(q.charge.slice(3)) }]);
    });
  const a = await audit(600);
  assert.deepEqual([a.observedShare, a.sufficientShare, a.withSufficientLead], [2/3,1/3,1]);
  assert.equal((await audit(0)).withSufficientLead, 2);
  await assert.rejects(audit(-1));
});

test("Application outcome comparison requires the same latest charge and keeps source times", async () => {
  const name = "payment_3ds_diagnosis", t = tasks["stripe/" + name];
  const audit = latest => run(name, { ...t.options, stripeEvents: true,
    events: [{ attempt: "ch_A", at: now - 1, stage: "succeeded" }] }, async (path, query) => {
    if (path === "/v1/events") return list(path, [{ object: "event", type: "payment_intent.requires_action",
      id: "evt_A", created: now - 3, data: { object: { ...money, id: "pi_A", object: "payment_intent", latest_charge: "ch_A",
        livemode: false } } }]);
    const result = await t.mock({ path, query });
    if (path.includes("payment_intents")) result.body.latest_charge = latest;
    return result;
  });
  const a = await audit("ch_A");
  assert.deepEqual(a.statusComparison, { conflict: true, possibleReadSkew: true, collectionStartedAt: now });
  assert.deepEqual(a.milestones.map(e => [e.source, e.at, e.statusConflict]),
    [["stripe", now - 3, null], ["application", now - 1, true]]);
  assert.equal(a.chronologyConflict, false);
  assert.equal((await audit("ch_B")).statusComparison, null);
});

function slot() {
  return { save(value) { this.saved = structuredClone(value); },
    advance(at) { this.previous = { at, value: this.saved }; } };
}
test("Resumable invoices defer judgment until the older draft finalized first is covered", async () => {
  const history = slot(), name = "price_migration_verifier";
  const options = { ...money, changeAt: now - 100, subscription: "sub_A", targetPrice: "price_A", unitMinor: 10,
    resumeInvoices: true, expectedItems: [{ item: "si_A", quantity: 1 }] };
  const key = collectors["stripe/" + name].historyKey;
  assert.notDeepEqual(key(options), key({ ...options, changeAt: now - 50 }));
  let repeat = false;
  const audit = at => run(name, options, (path, q) => {
    if (path === "/v1/invoices") {
      assert.equal(q.subscription, "sub_A");
      assert.equal(q["created[gte]"], undefined);
      assert.equal(q.starting_after, at === now ? undefined : "in_23");
      return list(path, Array.from({ length: at === now ? 24 : 1 }, (_, index) => {
        const n = at === now || repeat ? index : 24;
        return { object: "invoice", id: "in_" + n, currency: "usd", status: "paid", created: now - 1000 - n,
          parent: { type: "subscription_details", subscription_details: { subscription: "sub_A" } },
          status_transitions: { finalized_at: n === 0 ? now - 2 : n === 24 ? now - 40 : now - 200 } };
      }), at === now);
    }
    const invoice = path.split("/")[3];
    assert.ok(["in_0", "in_24"].includes(invoice));
    return list(path, [{ object: "line_item", id: "il_" + invoice, invoice, currency: "usd", subtotal: 10,
      parent: { type: "subscription_item_details", subscription_item_details: {
        subscription: "sub_A", subscription_item: "si_A", proration: false } },
      pricing: { type: "price_details", price_details: { price: invoice === "in_0" ? "price_A" : "price_old" } } }]);
  }, history, at);
  const first = await audit(now);
  assert.equal(first.scan.complete, false);
  assert.deepEqual(first.items, []);
  history.advance(now);
  repeat = true;
  await assert.rejects(audit(now + 1));
  repeat = false;
  const second = await audit(now + 2);
  assert.deepEqual(second.scan, { through: now, complete: true, invoices: 25 });
  assert.equal(second.items[0].result, "wrong_price");
  assert.equal(second.items[0].at, now - 40);
});

test("Pinned reader assignments keep persistent moves separate from recent changes", async () => {
  const history = slot(), expected = [{ reader: "tmr_X", store: "tml_A" }];
  const audit = at => run("terminal_fleet_audit", { live: false, comparePrevious: true, expectedAt: now - 1, expected },
    path => list(path, [{ object: "terminal.reader", id: "tmr_X", location: "tml_B" }]), history, at);
  const first = await audit(now);
  assert.equal(first.recentChanges, null);
  assert.equal(first.persistentMoves, 0);
  history.advance(now);
  const second = await audit(now + 1);
  assert.deepEqual([second.recentChanges, second.persistentMoves, second.confirmedDeviations], [0,1,1]);
  assert.equal(second.readers[0].result, "moved");
  assert.equal(second.readers[0].previousStore, second.readers[0].observedStore);
  expected.push(expected[0]);
  await assert.rejects(audit(now + 2));
});

test("Issuing timeout groups shared references while denial blocks all chains", async () => {
  let calls = 0;
  const audit = code => run("transaction_dispute_evidence_chain", { live: false, since: now - 60 }, path => {
    if (path.endsWith("/disputes")) return list(path, [1,2,3].map(i => ({ id: "idp_" + i,
      object: "issuing.dispute", transaction: "ipi_" + i, created: now })));
    const id = path.split("/").at(-1);
    if (id.startsWith("ipi_")) return { body: { object: "issuing.transaction", livemode: false, id,
      authorization: id === "ipi_3" ? "iauth_B" : "iauth_A" } };
    if (id === "iauth_A") { calls++; throw new CollectionFailure(code); }
    return { body: { object: "issuing.authorization", livemode: false, id } };
  });
  const a = await audit("timeout");
  assert.equal(calls, 1);
  assert.equal(a.verified.length, 1);
  assert.equal(a.pending.length, 1);
  assert.equal(a.pending[0].reason, "timeout");
  assert.equal(a.pending[0].disputes.length, 2);
  await assert.rejects(audit("access_denied"), /access_denied/);
  await assert.rejects(audit("invalid_response"), /invalid_response/);
});

test("HTTP delivery separates late initial attempts from recovery after failure", async () => {
  const created = now - 200, destination = "checkout";
  const row = (event, seconds, status) => ({ destination, created, event, at: created + seconds, status, livemode: false });
  const audit = complete => run("webhook_delivery_lag_vs_edge", { live: false, destination,
    duration: 100, followUp: 100, delayThreshold: 10, completeThrough: now, complete,
    httpLog: [row("evt_A",15,200), row("evt_A",2,503), row("evt_B",15,200)] });
  const { recent } = await audit(true);
  assert.deepEqual([recent.delayed, recent.initialDelays, recent.retryDelays], [2,1,1]);
  assert.deepEqual(recent.firstAttempts.map(r => [r.firstAt,r.firstHttpClasses,r.recoverySeconds]),
    [[created + 2,["5xx"],13], [created + 15,["2xx"],null]]);
  const incomplete = (await audit(false)).recent;
  assert.deepEqual([incomplete.initialDelays, incomplete.retryDelays, incomplete.unattributedDelays], [null,null,2]);
});

test("a safer brand mix masks an increase in declines on comparable attempts", async () => {
  // Same ten recent common attempts. Old rates and mix predict five declines.
  // Old rates at the current mix predict two. One brand now contributes one
  // additional decline even though the observed common rate fell to 30%.
  const charges = [];
  function add(brand, recent, n, declines) {
    for (let i = 0; i < n; i++) charges.push({ id: "ch_" + charges.length, object: "charge", currency: "usd",
      created: now - (recent ? 10 : 120), payment_method_details: { type: "card", card: { brand } },
      outcome: { network_status: i < declines ? "declined_by_network" : "approved_by_network" } });
  }
  add("visa", false, 5, 5);
  add("mastercard", false, 5, 0);
  add("visa", true, 2, 2);
  add("mastercard", true, 8, 1);
  add("amex", false, 1, 1);
  add("jcb", true, 3, 3);
  const audit = () => run("authorization_pattern_analysis", { ...money, baselineStart: now - 200, duration: 100 },
    path => list(path, charges));
  const result = await audit();
  assert.equal(result.recentAtBaselineWeights, null);
  assert.deepEqual(result.commonAttribution, {
    recentAttempts: 10, observedDeclines: 3, expectedAtOldMix: 5, expectedAtRecentMix: 2,
    mixEffect: -3, withinBrandEffect: 1,
    rows: [{ brand: "mastercard", expectedDeclines: 0, excessDeclines: 1 },
      { brand: "visa", expectedDeclines: 2, excessDeclines: 0 }],
  });
  charges.reverse();
  assert.deepEqual(await audit(), result);
  charges.length = 3;
  assert.equal((await audit()).commonAttribution, null);
});

test("distinct-charge review windows ignore warnings too late for the first selected dispute", async () => {
  const disputes = [["a", 10], ["a", 100], ["b", 30], ["c", 50], ["d", 20]];
  const warningAges = { a: 100, b: 50, c: 70, d: 45 };
  const reads = [];
  const result = await run("fraud_coverage_gap_analysis", { ...money, since: now - 100, minimumReviewSeconds: 20 },
    (path, q) => {
      if (path === "/v1/disputes") return list(path, disputes.map(([c, age], i) =>
        ({ object: "dispute", id: "du_" + i, charge: "ch_" + c, currency: "usd", created: now - age })));
      reads.push(q.charge);
      return list(path, [{ object: "radar.early_fraud_warning", id: "issfr_" + q.charge,
        charge: q.charge, created: now - warningAges[q.charge.slice(3)] }]);
    });
  assert.equal(reads.length, 4);
  assert.equal(result.withSufficientLead, 4);
  assert.deepEqual(result.firstDisputeWindows, { charges: 4, withoutPrior: 1,
    frontier: [{ seconds: 25, chargesAtLeast: 1 }, { seconds: 20, chargesAtLeast: 3 }] });
});

test("the opening residual persists through locally balanced rows and sign reversals", async () => {
  const opening = { at: 100, balanceMinor: 120 };
  const checkpoints = [112,112,130,110,120,118].map((balanceMinor,i) => ({ at: 110 + i, balanceMinor }));
  const result = await run("balance_fund_flow_reconciliation", { ...money, opening,
    checkpoints: checkpoints.reverse(), entries: [] });
  assert.deepEqual(result.excursions, [
    { firstAt: 110, peakAt: 112, peakMinor: 10, reconciledAt: 114 },
    { firstAt: 115, peakAt: 115, peakMinor: -2, reconciledAt: null },
  ]);
  assert.equal(result.overallDifferenceMinor, -2);
});

test("opposing migration errors, possible earlier lines, missing items and ambiguous prices stay separate", async () => {
  const options = { ...money, price: "new", unitMinor: 100, changeAt: 100,
    items: ["A", "B", "C", "D", "E"].map(item => ({ item, quantity: 1 })),
    lines: [["A", 90], ["B", 110], ["C", 90], ["C", 125], ["C", 70, "unknown", 100],
      ["C", 20, "unknown", 102], ["D", 500, "unknown"]].map(([item, subtotalMinor, type = "regular", at = 101], i) =>
      ({ item, line: "L" + i, at, subtotalMinor, type, price: "new" })) };
  const audit = () => run("price_migration_verifier", options);
  const expected = { bounded: 3, unbounded: 2, overMinor: { min: "10", max: "35" }, underMinor: { min: "10", max: "40" } };
  assert.deepEqual((await audit()).subtotalExposure, expected);
  options.lines.reverse();
  assert.deepEqual((await audit()).subtotalExposure, expected);
  options.lines.length = 0;
  assert.deepEqual((await audit()).subtotalExposure, { bounded: 0, unbounded: 5, overMinor: null, underMinor: null });
});

test("migration sums preserve individual minor units beyond Number.MAX_SAFE_INTEGER", async () => {
  const items = Array.from({ length: 32 }, (_, i) => ({ item: "I" + i, quantity: 1000 }));
  const lines = items.map(({ item }, i) => ({ line: "L" + i, type: "regular", item,
    at: now, price: null, subtotalMinor: i ? 0 : -1 }));
  const result = await run("price_migration_verifier", { ...money, price: "target",
    changeAt: now, unitMinor: 1e12, items, lines });
  assert.deepEqual(result.subtotalExposure.underMinor, { min: "32000000000000001", max: "32000000000000001" });
});
