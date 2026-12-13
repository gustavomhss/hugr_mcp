import { test } from "node:test";
import assert from "node:assert/strict";
import { z } from "zod";
import { collectors } from "./stripe.mjs";
import { tasks } from "./stripe.examples.mjs";

async function run(id, change = () => {}, modify = () => {}) {
  const c = collectors[id], t = tasks[id], options = structuredClone(t.options);
  change(options);
  return c.answer.parse(await c.collect(c.config.parse(options), {
    now: t.now, async get(path, query = {}) {
      const result = await t.mock({ path, query });
      modify(result.body, path, query);
      return result;
    },
  }));
}
for (const [id, t] of Object.entries(tasks)) test(id + " operator case", async () => {
  z.toJSONSchema(collectors[id].config, { io: "input" });
  z.toJSONSchema(collectors[id].answer, { io: "output" });
  const answer = await run(id);
  for (const [key, value] of Object.entries(t.expected)) {
    assert.deepEqual(key.split(".").reduce((x, k) => x[k], answer), value);
  }
  assert.doesNotMatch(JSON.stringify(answer), /example.invalid|iauth_|tmr_|tml_|du_|ch_|pi_|issfr_/);
});
const auth = "stripe/authorization_pattern_analysis";
test("card mix excludes py_ rows without a decision and preserves eligible cards", async () => {
  const original = await run(auth);
  const mixed = id => run(auth, undefined, b => {
    b.data.unshift({ ...b.data[0], id, outcome: null, payment_method_details: null });
  });
  assert.equal(original.baseline.attempts + original.recent.attempts, 20);
  assert.deepEqual(await mixed("py_A"), { ...original, excludedDecisionOrBrand: 1 });
  await assert.rejects(mixed("py_"), z.ZodError);
  await assert.rejects(mixed("pi_A"), z.ZodError);
});
test("pagination and omitted baseline cohort", async () => {
  const a = await run(auth, undefined, (b, _, q) => {
    if (!q.starting_after) { b.data = b.data.slice(0, 8); b.has_more = true; }
    else { assert.equal(q.starting_after, "ch_R7"); b.data = b.data.slice(10); }
  });
  assert.equal(a.recentAtBaselineWeights, null);
  assert.equal(a.recent.attempts, 8);
  await assert.rejects(run(auth, undefined, b => { b.has_more = true; }));
  await assert.rejects(run(auth, undefined, b => { b.data[0].livemode = true; }));
  const empty = await run(auth, undefined, b => { b.data = []; });
  assert.equal(empty.recent.declineRate, null);
});
test("duplicate ledger movement fails closed", async () => {
  await assert.rejects(run("stripe/balance_fund_flow_reconciliation", o => o.entries.push(o.entries[0])));
});
test("tied cancellation and foreign card", async () => {
  const id = "stripe/card_cancellation_verifier";
  const tied = await run(id, o => { o.history[0].at += 3600; });
  assert.equal(tied.pending[1].relation, "unknown_time");
  await assert.rejects(run(id, undefined, b => { b.data[0].card = "ic_wrong"; }));
  await assert.rejects(run(id, undefined, b => { b.data[0].card = "ic_A"; }));
  await assert.rejects(run(id, undefined, b => { b.data[0].card.id = "ic_wrong"; }));
  await assert.rejects(run(id, undefined, b => { b.data[0].card.livemode = true; }));
  const unlinked = await run(id, undefined, b => { b.data[0].card = null; });
  assert.equal(unlinked.pending[0].relation, "unlinked");
});
test("conflicting dispute updates, missing history and current state", async () => {
  const id = "stripe/dispute_portfolio_review";
  const a = await run(id, o => {
    o.revisions.pop();
    o.revisions.push({ ...o.revisions[1], status: "won" });
  });
  assert.equal(a.lossShare, null);
  assert.deepEqual(a.decisions.map(d => d.result), ["conflict", "no_history"]);
  const b = await run(id, o => { delete o.cutoff; delete o.revisions; }, p => { p.data[0].currency = "eur"; });
  assert.equal(b.excludedCurrency, 1);
  assert.equal(b.lossShare, 0);
});
test("ties are not prior warnings and charge mismatches abort the batch", async () => {
  const id = "stripe/fraud_coverage_gap_analysis";
  const result = await run(id, undefined, (b,p) => {
    if (p.includes("radar")) b.data = [{ ...b.data[0], created: 1699996400 }];
  });
  assert.equal(result.withPrior, 0);
  assert.equal(result.disputes[0].simultaneous, 1);
  await assert.rejects(run(id, undefined, (b,p) => { if (p.includes("radar")) b.data[0].charge = "ch_B"; }));
});
test("different latest charge does not complete selected attempt", async () => {
  const a = await run("stripe/payment_3ds_diagnosis", undefined, b => {
    if (b.object === "payment_intent") { b.latest_charge = "ch_B"; b.status = "succeeded"; b.next_action = null; }
  });
  assert.equal(a.currentStatus, null);
  assert.equal(a.currentActionPresent, null);
  assert.equal(a.returnEvidence, "unknown");
});
test("tied invoice candidates are ambiguous", async () => {
  const a = await run("stripe/price_migration_verifier", o => { o.lines[2].at = o.lines[1].at; });
  assert.equal(a.items[0].result, "ambiguous");
  assert.equal(a.items[0].differenceMinor, null);
});
test("partial roster cannot establish global absence", async () => {
  const a = await run("stripe/terminal_fleet_audit", o => o.expected.push(o.expected[0]), b => {
    b.data = Array.from({ length: 40 }, (_,i) => ({ ...b.data[0], id: "tmr_Z" + i }));
    b.has_more = true;
  });
  assert.equal(a.missing, null);
  assert.equal(a.readers[0].result, "duplicate_roster");
  assert.equal(a.readers[1].result, "unconfirmed");
});
test("wrong transaction never advances to authorization", async () => {
  const id = "stripe/transaction_dispute_evidence_chain";
  for (const returned of ["T2", "T1"]) {
    const a = await run(id, o => {
      Object.assign(o.transactions[0], { returned, authorization: "A1" });
      o.authorizations.push({ requested: "A1", returned: "A1" });
    });
    if (returned === "T2") {
      assert.equal(a.pending[0].reason, "wrong_reference");
      assert.equal(a.unusedAuthorizations, 1);
    } else assert.equal(a.verified.length, 2);
  }
});
test("delivery start conflicts fail before window filtering for the selected destination", async () => {
  const id = "stripe/webhook_delivery_lag_vs_edge";
  const audit = (offset, reverse, destination = "checkout") => run(id, o => {
    const row = o.attempts[0];
    o.attempts = [
      { ...row, destination, started: o.baselineStart + offset, success: false },
      { ...row, started: o.baselineStart + 1, success: true },
    ];
    if (reverse) o.attempts.reverse();
  });
  for (const offset of [-1, 0]) for (const reverse of [true, false])
    await assert.rejects(audit(offset, reverse), /stripe_inconsistent_evidence/);
  const other = await audit(-1, false, "other");
  assert.equal(other.excludedOtherDestination, 1);
  assert.equal(other.baseline.completed, 1);
  const outside = await run(id, o => { o.attempts[0].started--; });
  assert.equal(outside.excludedOutside, 1);
  assert.equal(outside.baseline.deliveries, 99);
});
test("first success wins, late retries remain censored and incomplete logs suppress pending counts", async () => {
  const id = "stripe/webhook_delivery_lag_vs_edge";
  const a = await run(id, o => {
    const last = o.attempts.at(-1);
    o.complete = false;
    o.attempts.push({ ...last, at: last.started + 101, success: true }, { ...o.attempts[0], at: last.started - 99 });
  });
  assert.equal(a.excludedAfterFollowUp, 1);
  assert.equal(a.recent.pending, null);
  assert.equal(a.recent.unresolved, 50);
  assert.equal(a.baseline.delayed, 9);
  await assert.rejects(run(id, o => { o.completeThrough--; }));
});
test("unknown brands and unsupported network outcomes are excluded independently of currency", async () => {
  const answer = await run(auth, undefined, b => {
    b.data[0].payment_method_details.card.brand = "unrecognized";
    b.data[1].outcome.network_status = "not_sent_to_network";
    b.data[2].currency = "eur";
  });
  assert.equal(answer.excludedCurrency, 1);
  assert.equal(answer.excludedDecisionOrBrand, 2);
  assert.equal(answer.recent.attempts, 7);
  assert.doesNotMatch(JSON.stringify(answer), /unrecognized/);
});
test("Link is a documented card brand and unknown values stay excluded", async () => {
  const answer = await run(auth, undefined, b => {
    b.data[0].payment_method_details.card.brand = "link";
    b.data[1].payment_method_details.card.brand = "unknown";
  });
  assert.equal(answer.groups.find(g => g.brand === "link").recent.declines, 1);
  assert.equal(answer.excludedDecisionOrBrand, 1);
});
test("incomplete financial page, interrupted reads and unsupported response shapes fail closed", async () => {
  const id = "stripe/fraud_coverage_gap_analysis";
  await assert.rejects(run(id, undefined, b => { b.has_more = true; b.data = []; }));
  await assert.rejects(run(id, undefined, b => { delete b.has_more; }));
  for (const reason of ["timeout", "rate_limited"]) {
    await assert.rejects(run(id, undefined, (_, path) => {
      if (path.includes("radar")) throw Error(reason);
    }), new RegExp(reason));
  }
});
