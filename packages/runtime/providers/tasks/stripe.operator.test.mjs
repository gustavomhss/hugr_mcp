import { test } from "node:test";
import assert from "node:assert/strict";
import { collectors } from "./stripe.mjs";
import { tasks } from "./stripe.examples.mjs";
import { collectTask, bindTask } from "./bind.mjs";

async function audit(name, options, modify, history) {
  const id = "stripe/" + name, entry = collectors[id], t = tasks[id];
  const parsed = entry.config.parse({ ...structuredClone(t.options), ...options });
  const kind = entry.kindFor(parsed);
  const data = await collectTask({ id, entry, kind, options: parsed, connection: {} }, {
    now: t.now, history, async get(path, query = {}) {
      const result = await t.mock({ path, query });
      modify(result.body, t.now);
      return result;
    },
  });
  bindTask(id, entry, JSON.parse(JSON.stringify(data)));
  return data.answer;
}

test("bounds post-cancellation exposure by both link and timing without treating missing amounts as zero", async () => {
  const name = "card_cancellation_verifier", { options } = tasks["stripe/" + name];
  const read = (amount, history = options.history) => audit(name, { history }, body => {
    const row = body.data[0];
    body.data = [1, 0, -1, 3, null].map((delta, i) => ({ ...row, id: "iauth_" + i,
      created: delta === null ? null : options.history[0].at + delta,
      amount: [80, 40, null, amount, 15][i], card: [2, 3].includes(i) ? null : row.card }));
  });
  const a = await read(50);
  assert.deepEqual(a.afterExposure, { minCount: 1, maxCount: 4, minMinor: 80, maxMinor: 185,
    firstCertainDelaySeconds: 1, checkAmount: [], checkTimingOrLink: [1, 3, 4].map(i => a.pending[i].authorization).sort() });
  const b = await read(null);
  assert.equal(b.afterExposure.maxMinor, null);
  assert.deepEqual(b.afterExposure.checkAmount, [a.pending[3].authorization]);
  assert.equal((await read(50, [...options.history, { ...options.history[0], state: "active" }])).afterExposure, null);
});

test("strict loss majority requires both open disputes at the tie and excludes unclassified histories", async () => {
  const name = "dispute_portfolio_review", { now } = tasks["stripe/" + name];
  const revisions = ["lost", "won", "under_review", "needs_response"].map((status, i) => ({
    dispute: "du_" + i, amountMinor: [30, 40, 30, 20][i], status, at: now - 200, currency: "usd" }));
  const read = revisions => audit(name, { revisions }, body => {
    body.data = Array.from({ length: 5 }, (_, i) => ({ ...body.data[0], id: "du_" + i, amount: 999 }));
  });
  const a = await read(revisions);
  assert.deepEqual(a.openScenarios, { denominatorMinor: 120, excluded: 1,
    lossShareIfAllWon: 0.25, lossShareIfAllLost: 80/120,
    majorityLossWitness: a.decisions.slice(2, 4).map(d => d.dispute) });
  assert.deepEqual((await read([...revisions].reverse())).openScenarios, a.openScenarios);
  assert.equal((await read([])).openScenarios.lossShareIfAllLost, null);
  assert.equal((await read(revisions.slice(0, 2))).openScenarios.majorityLossWitness, null);
  assert.deepEqual((await read(revisions.slice(0, 1))).openScenarios.majorityLossWitness, []);
});

test("repeated action milestones bound delays, suppress reversed times and distinguish incomplete returns", async () => {
  const name = "payment_3ds_diagnosis", { now } = tasks["stripe/" + name];
  const events = ["required", "required", "opened", "opened"].map((stage, i) =>
    ({ attempt: "ch_A", stage, at: now - [100, 90, 60, 50][i] }));
  const read = (returnsComplete, modify = () => {}) => audit(name, { events, returnsComplete }, modify);
  assert.deepEqual((await read(false)).handoff, { review: "check_return_coverage", secondsSinceLastMilestone: 50,
    requirementToOpen: { minSeconds: 30, maxSeconds: 50 }, openToReturn: null, returnToOutcome: null });
  assert.equal((await read(true)).handoff.review, "check_unrecorded_return");
  assert.equal((await read(true, body => { if (body.latest_charge) body.latest_charge = "ch_B"; })).handoff.review,
    "check_selected_attempt");
  events.push({ attempt: "ch_A", stage: "returned", at: now - 50 });
  assert.deepEqual((await read(true)).handoff.openToReturn, { minSeconds: 0, maxSeconds: 10 });
  events.push({ attempt: "ch_A", stage: "succeeded", at: now - 30 });
  assert.equal((await read(true)).handoff.review, "reconcile_conflict");
  events.push({ attempt: "ch_A", stage: "opened", at: now - 10 });
  assert.equal((await read(true)).handoff.openToReturn, null);
});

test("store totals expose masked replacements and preserve distinct deficit and surplus even at equal fleet size", async () => {
  const name = "terminal_fleet_audit", { now, options } = tasks["stripe/" + name];
  const expected = [...options.expected, { reader: "tmr_Z", store: "tml_C" }];
  const read = expected => audit(name, { expected }, body => {
    body.data.push({ ...body.data[0], id: "tmr_O", location: "tml_D" });
  });
  const a = await read(expected);
  const [extra, x, y, z] = a.readers;
  assert.deepEqual(a.storeBalance, { shortfall: 1, excess: 1, maskedMismatches: 2,
    balancedButWrong: [x.observedStore, y.observedStore].sort(), short: z.expectedStores, surplus: [extra.observedStore] });
  assert.equal((await read([...expected, expected[0]])).storeBalance, null);
  const roster = Array.from({ length: 40 }, (_, i) => ({ reader: "tmr_" + i, store: "tml_" + i }));
  const full = partial => audit(name, { expected: roster, comparePrevious: true }, body => {
    body.has_more = partial;
    body.data = roster.map((_, i) => ({ ...body.data[0], id: "tmr_X" + i, location: "tml_X" + i }));
  }, { previous: { at: now - 1, value: roster }, save() {} });
  assert.equal((await full(true)).storeBalance, null);
  assert.equal((await full(false)).storeBalance.shortfall, 40);
});
