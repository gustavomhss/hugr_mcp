import test from "node:test";
import assert from "node:assert/strict";
import { loadFile } from "./files.mjs";
import { investigate, investigationPlan } from "./investigations.mjs";

const example = await loadFile(new URL("../examples/investigation-apis.json", import.meta.url));
const local = await loadFile(new URL("../examples/investigation.json", import.meta.url));
const { start, end, billing } = example;
const baseline = start - 86400;
const signal = new AbortController().signal;
const cost = "investigate_cost_anomaly", revenue = "investigate_revenue_drop";
const only = name => ({ ...example, billing: { [name]: billing[name] } });
async function ask(registry, name, detail = "evidence") {
  const r = await registry.get(name).invoke({ detail }, signal);
  assert.equal(r.isError, undefined, JSON.stringify(r.content));
  return r.structuredContent.findings;
}
const env = {
  STRIPE_SECRET_KEY: "private", VERCEL_TOKEN: "private", SUPABASE_ACCESS_TOKEN: "private",
  AWS_ACCESS_KEY_ID: "private", AWS_SECRET_ACCESS_KEY: "private",
};
const clock = () => (end + 86400) * 1000;
const charge = (id, created, amount_captured) => ({
  id, object: "charge", created, amount_captured, livemode: false,
  customer: "cus_example", currency: "usd", status: "succeeded",
});
const page = (data, has_more = false) => Response.json({ object: "list", url: "/v1/charges", data, has_more });
const period = (Start, End, Amount) => ({
  TimePeriod: { Start, End }, Estimated: false, Total: { UnblendedCost: { Amount, Unit: "USD" } },
});
const prior = period("2025-03-08", "2025-03-09", "2.000000001");
const current = period("2025-03-09", "2025-03-10", "6.005");
const focus = (ChargePeriodStart, ChargePeriodEnd, BilledCost, SkuId) => ({
  ChargePeriodStart, ChargePeriodEnd, BilledCost, SkuId, BillingCurrency: "USD",
  BillingAccountId: "org_parent", SubAccountId: "team_example",
});
const yesterday = "2025-03-08T08:00:00Z", today = "2025-03-09T08:00:00Z", tomorrow = "2025-03-10T07:00:00Z";
const lines = (...rows) => new Response(rows.map(x => JSON.stringify(x)).join("\r\n") + "\n");
const account = { Account: billing.aws.accountId };
const stdout = value => ({ stdout: JSON.stringify(value) });

test("all four APIs without statements, exact read scopes, DST, sub-cent totals and no reads on MCP calls", async () => {
  const plan = await investigationPlan(example);
  assert.deepEqual(plan.questions.map(q => q.name), [revenue, cost]);
  assert.equal(plan.collection.length, 4);
  const reads = [];
  const host = { env, clock,
    async fetchImpl(url, init) {
      const q = Object.fromEntries(url.searchParams);
      reads.push([url.hostname, url.pathname, q]);
      assert.equal(init.redirect, "error");
      assert.equal(init.method, "GET");
      if (url.hostname === "api.stripe.com") {
        assert.equal(url.pathname, "/v1/charges");
        assert.equal(q["created[gte]"], String(baseline));
        assert.equal(q["created[lt]"], String(end));
        assert.equal(q.customer, "cus_example");
        if (!q.starting_after) return page([charge("ch_A", start, 700),
          { ...charge("ch_B", start, 500), currency: "eur" }], true);
        assert.equal(q.starting_after, "ch_B");
        return page([charge("ch_C", baseline, 1000)]);
      }
      if (url.hostname === "api.vercel.com") {
        assert.equal(url.pathname, "/v1/billing/charges");
        assert.equal(init.headers.accept, "application/jsonl");
        assert.deepEqual(q, { teamId: "team_example", from: "2025-03-08T08:00:00.000Z", to: "2025-03-10T07:00:00.000Z" });
        return lines(focus(yesterday, today, 1, "sku1"), focus(today, tomorrow, 1.004, "sku1"),
          focus(today, tomorrow, 0.004, "sku2"));
      }
      assert.equal(url.href, "https://api.supabase.com/v1/projects/abcdefghijklmnopqrst/billing/addons");
      return Response.json({ selected_addons: [{ type: "compute_instance", variant: {
        id: "ci_micro", name: "Micro", price: { amount: 0.01, interval: "hourly", type: "usage", description: "Micro" },
      } }], available_addons: [] });
    },
    async run(cmd, args) {
      reads.push(args);
      assert.equal(cmd, "aws");
      if (args[0] === "sts") return stdout(account);
      assert.deepEqual(args.slice(0, 4), ["ce", "get-cost-and-usage", "--region", "us-east-1"]);
      const body = JSON.parse(args.at(-1));
      assert.deepEqual(body.TimePeriod, { Start: "2025-03-08", End: "2025-03-10" });
      assert.deepEqual(body.Filter.And[0].Dimensions.Values, [account.Account]);
      assert.deepEqual(body.Filter.And[1].Dimensions.Values, ["us-west-2"]);
      assert.deepEqual(body.Filter.And[2].Tags.Values, ["shop"]);
      return stdout(body.NextPageToken === "p2" ? { ResultsByTime: [current] }
        : { ResultsByTime: [prior], NextPageToken: "p2" });
    },
  };
  const map = await investigate(example, host);
  assert.equal(reads.length, 7);
  const a = await ask(map, revenue), b = await ask(map, cost);
  assert.equal(b.sensitivity,undefined);
  assert.deepEqual(a.sensitivity,{kind:"drop_concentration",currency:"USD",basis:"gross_captures",
    largestAdverseMinor:1000,deltaWithoutLargestMinor:700,minimumEntriesToEraseDrop:1});
  assert.equal(b.review, undefined, "Pacific and UTC day totals do not share an interval");
  assert.deepEqual(a.review, {kind:"capture_mix",currency:"USD",atBaselineAverageMinor:1000,
    volumeDeltaMinor:0,averageDeltaMinor:-300,pending:0});
  assert.equal(a.outcome, "observed");
  assert.match(a.explanation, /Gross captures/);
  assert.equal(a.evidence[0].metrics.deltaMinor, -300);
  assert.equal(a.evidence[0].metrics.excludedCurrency, 1);
  assert.equal(b.outcome, "observed");
  assert.match(b.explanation, /401 for aws/);
  assert.equal(b.evidence.find(r => r.provider === "vercel").metrics.deltaMinor, 1);
  const project = b.evidence.find(r => r.provider === "supabase");
  assert.equal(project.state, "context");
  assert.equal(project.metrics.historicalBill, false);
  assert.equal(project.metrics.ci_micro, 0.01);
  assert(!/private|team_example|cus_example|ch_A|123456789012/.test(JSON.stringify([a,b])));
  assert.deepEqual(await ask(map, revenue), a);
  const gross = await ask(map, revenue, "summary"), costs = await ask(map, cost, "summary");
  assert.match(gross.explanation, /Gross captures changed by USD -3.00/);
  assert.match(gross.uncertainty, /exclude refunds, fees and settlement/);
  assert.match(costs.uncertainty, /Pacific days/);
  assert.doesNotMatch(costs.explanation, /Combined change/);
  assert(!/private|team_example|cus_example|ch_A|123456789012/.test(JSON.stringify([gross,costs])));
  assert.equal(reads.length, 7);
  const single = await ask(await investigate(only("aws"), host), cost, "summary");
  assert.match(single.explanation, /aws cost changed by 401 minor units of USD/);
  assert.match(single.uncertainty, /One bill cannot establish a cross-provider ranking/);
});

test("missing scope, mode mismatch, conflicting statements and AWS cost consent fail before reads", async () => {
  for (const update of [
    c => { delete c.billing.aws.acceptCostExplorerCharges; },
    c => { c.billing.aws.acceptCostExplorerCharges = false; },
    c => { c.billing.stripe.live = true; },
    c => { delete c.billing.stripe.customer; },
    c => { c.billing.stripe.accountWide = true; },
    c => { c.end--; },
    c => { c.billing.vercel.teamId = ""; },
    c => { c.billing.stripe.token = "private"; },
  ]) {
    const c = structuredClone(example);
    update(c);
    await assert.rejects(investigationPlan(c));
  }
  await assert.rejects(investigationPlan({ ...local, environment: "test",
    finance: { ...local.finance, environment: "test" }, billing: only("stripe").billing, sources: [] }));
});

test("a verified empty current charge window is zero, denied or truncated reads stay unknown", async () => {
  const config = only("stripe"), old = charge("ch_old", baseline, 1234);
  const run = async fetchImpl => ask(await investigate(config, { env, clock, fetchImpl }), revenue);
  const ok = await run(async () => page([old]));
  assert.equal(ok.evidence[0].metrics.afterMinor, 0);
  assert.equal(ok.evidence[0].metrics.deltaMinor, -1234);
  for (const [reply, reason] of [
    [() => page([]), "no_data"], [() => page([old], true), "invalid_response"],
    [() => page([{ ...old, customer: "cus_other" }]), "scope_mismatch"],
    [() => page([{ ...old, created: end }]), "invalid_response"],
    [() => new Response("secret", { status: 403 }), "access_denied"],
    [() => new Response("secret", { status: 429 }), "rate_limited"],
  ]) {
    const r = await run(reply);
    assert.equal(r.outcome, "inconclusive");
    assert.equal(r.gaps[0].reason, reason);
    assert.equal(r.evidence.length, 0);
  }
});

test("AWS estimates, absent days, cross-account results and duplicates never become totals", async () => {
  for (const [identity, rows, reason] of [
    [account, [prior], "incomplete_period"], [account, [prior, prior], "invalid_response"],
    [account, [prior, { ...current, Estimated: true }], "estimated_cost"],
    [{ Account: "000000000000" }, [], "scope_mismatch"],
  ]) {
    const map = await investigate(only("aws"), { clock, env, run: async (_, args) =>
      stdout(args[0] === "sts" ? identity : { ResultsByTime: rows }) });
    const r = await ask(map, cost);
    assert.equal(r.outcome, "inconclusive");
    assert.equal(r.gaps.find(g => g.source.startsWith("aws-ce")).reason, reason);
  }
});

test("invalid Vercel stream, duplicates, missing period, wrong team and open day", async () => {
  const line = focus(yesterday, today, 100, "sku1");
  for (const [fetchImpl, reason] of [
    [() => new Response('{"value":1}\n{'), "invalid_response"],
    [() => lines(line, line), "duplicate_charge"], [() => lines(line), "incomplete_period"],
    [() => lines({ ...line, SubAccountId: "team_other" }), "scope_mismatch"],
    [() => new Response("x".repeat(2097153)), "response_too_large"],
  ]) {
    const r = await ask(await investigate(only("vercel"), { clock, env, fetchImpl }), cost);
    assert.equal(r.outcome, "inconclusive");
    assert(r.gaps.some(g => g.reason === reason));
  }
  const closed = await investigate(only("vercel"), { env, clock: () => end * 1000, fetchImpl: assert.fail });
  assert((await ask(closed, cost)).gaps.some(g => g.reason === "open_period"));
});

test("operational results survive billing denial with no file or live account", async () => {
  const c = { ...local, billing: { stripe: { accountWide: true, live: true, currency: "usd" } } };
  delete c.finance;
  const r = await investigate(c, { env: {}, clock, fetchImpl: assert.fail });
  assert.equal((await ask(r, "investigate_payment_failure")).outcome, "observed");
  const report = await ask(r, revenue);
  assert.equal(report.outcome, "inconclusive");
  assert(report.gaps.some(g => g.reason === "not_configured"));
  assert(report.evidence.some(e => e.source === "stripe/payment_failure_triage"));
});

test("Vercel requires every Pacific date, including the short DST day, or independent zero evidence", async () => {
  const config = { ...only("vercel"), end: start + 7 * 86400 };
  const midnight = i => new Date((start + i * 86400 + (i <= 0 ? 8 : 7) * 3600) * 1000).toISOString();
  const rows = Array.from({ length: 14 }, (_, i) => focus(midnight(i - 7), midnight(i - 6), 1, "sku"));
  rows.splice(2, 1);
  const run = async confirmedZeroDays => {
    config.billing.vercel = { ...billing.vercel, confirmedZeroDays };
    return ask(await investigate(config, {
      env, clock: () => (config.end + 86400) * 1000, fetchImpl: () => lines(...rows),
    }), cost);
  };
  const gap = await run(undefined);
  assert.equal(gap.outcome, "inconclusive");
  assert.equal(gap.evidence.length, 0);
  assert(gap.gaps.some(g => g.reason === "incomplete_period"));
  const ok = await run(["2025-03-04"]);
  assert.equal(ok.outcome, "observed");
  const m = ok.evidence[0].metrics;
  assert.deepEqual([m.beforeMinor, m.afterMinor, m.deltaMinor, m.daysWithRows, m.confirmedZeroDays], [600, 700, 100, 13, 1]);
  assert((await run(["2025-03-09"])).gaps.some(g => g.reason === "conflicting_zero_day"));
  for (const dates of [["2025-03-04", "2025-03-04"], ["2025-03-16"], ["2025-02-30"]])
    await assert.rejects(run(dates));
});

test("Stripe separates capture count from mean value in the selected currency and creation period", async () => {
  const review = async (n, amount, currency = "usd") => {
    const c = structuredClone(only("stripe"));
    c.billing.stripe.currency = currency;
    const make = (count, at, value) => Array.from({ length: count }, (_, i) =>
      ({ ...charge("ch_" + at + "n" + i, at, value), currency }));
    const data = [...make(n, start, amount), { ...charge("ch_pending", start, 0), status: "pending", currency },
      { ...charge("ch_zero", start, 0), currency }, { ...charge("ch_failed", start, 0), status: "failed", currency },
      { ...charge("ch_other", start, 900), currency: "eur" }, ...make(10, baseline, 100)];
    return ask(await investigate(c, { env, clock, fetchImpl: async () => page(data) }), revenue);
  };
  for (const [n, amount] of [[5, 100], [10, 50]]) {
    const f = await review(n, amount);
    const m = f.evidence[0].metrics;
    assert.equal(f.coverage, "partial");
    assert.equal(m.deltaMinor, -500);
    assert.equal(f.review.volumeDeltaMinor, n === 5 ? -500 : 0);
    assert.equal(f.review.averageDeltaMinor, n === 5 ? 0 : -500);
    assert.equal(f.review.pending, 1);
    assert.equal(m.deltaDisplay, "USD -5.00");
    assert.match(f.explanation, /USD -5\.00/);
    assert.deepEqual([m.beforeCaptures, m.afterCaptures], [10, n]);
    assert.deepEqual([m.beforeAverageMinor, m.afterAverageMinor], [100, amount]);
    assert.deepEqual([m.beforePending, m.afterPending, m.pending], [0, 1, 1]);
    assert.equal(m.excludedCurrency, 1);
  }
  const noCaptures = (await review(0, 0, "jpy")).evidence[0].metrics;
  assert.equal(noCaptures.afterCaptures, 0);
  assert.equal(noCaptures.afterAverageMinor, null);
  assert.equal(noCaptures.deltaDisplay, "JPY -1000");
});

test("direct captures attribute change to count first and leave rounding in the residual", async () => {
  const read = async (prior, current) => {
    const rows = (values, at) => values.map((v,i) => charge("ch_" + at + "x" + i,at,v));
    const data = [...rows(current,start),...rows(prior,baseline)];
    return (await ask(await investigate(only("stripe"),{env,clock,fetchImpl:async()=>page(data)}),revenue)).review;
  };
  assert.deepEqual(await read([100,101],[90]),{kind:"capture_mix",currency:"USD",
    atBaselineAverageMinor:101,volumeDeltaMinor:-100,averageDeltaMinor:-11,pending:0});
  assert.deepEqual(await read([100,101],[]),{kind:"capture_mix",currency:"USD",
    atBaselineAverageMinor:0,volumeDeltaMinor:-201,averageDeltaMinor:0,pending:0});
  assert.equal(await read([],[90]),undefined);
  assert.equal(await read([1000000000000000],Array(10).fill(1)),undefined);
});

test("Vercel duplicates ignore JSON object order while retaining all charge dimensions", async () => {
  const prior = focus(yesterday, today, 10, "sku");
  const current = { ...focus(today, tomorrow, 6, "sku"), Tags: [{ region: "east", project: "demo" }] };
  const reverse = value => Object.fromEntries(Object.entries(value).reverse());
  const read = (...extra) => investigate(only("vercel"), {
    clock, env, fetchImpl: () => lines(prior, current, ...extra),
  });
  for (const copy of [current, reverse(current), { ...current, Tags: current.Tags.map(reverse) }]) {
    const registry = await read(copy);
    for (const detail of ["summary", "evidence"]) {
      const f = await ask(registry, cost, detail);
      assert.equal(f.outcome, "inconclusive");
      assert(f.gaps.some(g => g.source === "vercel/billing_charges" && g.reason === "duplicate_charge"));
      if (detail === "evidence") assert.deepEqual(f.evidence, []);
    }
  }
  for (const distinct of [{ ...current, SkuId: "other" }, { ...current, Tags: [{ region: "west", project: "demo" }] }]) {
    const f = await ask(await read(distinct), cost);
    assert.equal(f.outcome, "observed");
    assert.equal(f.evidence[0].metrics.deltaMinor, 200);
  }
});

test("single Vercel bill summary identifies Pacific days and the actual DST interval", async () => {
  const registry = await investigate(only("vercel"), { env, clock,
    fetchImpl: () => lines(focus(yesterday, today, 10, "sku"), focus(today, tomorrow, 6, "sku")) });
  const s = await ask(registry, cost, "summary"), f = await ask(registry, cost);
  const { calendar, currentStart, currentEnd, deltaMinor } = f.evidence[0].metrics;
  assert.equal(calendar, "America/Los_Angeles");
  assert.equal(currentEnd - currentStart, 23 * 3600);
  assert.equal(deltaMinor, -400);
  assert.equal(s.outcome, "not_observed");
  assert.match(s.uncertainty, /Pacific days/);
  assert.match(s.uncertainty, /One bill cannot establish a cross-provider ranking/);
  for (const at of [currentStart, currentEnd]) assert(s.uncertainty.includes(new Date(at * 1000).toISOString()));
});
