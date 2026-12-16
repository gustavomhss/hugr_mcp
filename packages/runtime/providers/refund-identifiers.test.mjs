import assert from "node:assert/strict";
import { after, test } from "node:test";
import { randomBytes } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { collectBatch, preflight, replayBatch } from "./session.mjs";

// Every provider request below uses the scripted transport; never fall back to HTTP.
const originalFetch = globalThis.fetch;
globalThis.fetch = async () => { assert.fail("unexpected provider access"); };
after(() => { globalThis.fetch = originalFetch; });

const id = "stripe/ops_charge_refund_resolver", name = "stripe_refund_reconciliation";
const now = 1700000000;
const charge = {
  object: "charge", id: "py_scope", payment_intent: "pi_scope", currency: "usd",
  created: now - 90, livemode: false, captured: true, status: "succeeded", amount_captured: 1000,
};
const current = { mode: "refunds_only", live: false, id: charge.id };
const reconciliation = {
  account: "shop", charge: "sale", live: false, id: charge.id, capturedAt: now - 60,
  requests: [{ id: "approval", at: now - 50, currency: "usd", amountMinor: 600, state: "approved" }],
};
const refund = (id, status, amount, seconds) => ({
  object: "refund", id, charge: charge.id, status, amount, currency: "usd", created: now - seconds,
});
const pending = refund("pyr_wait", "pending", 200, 10);
const failed = refund("pyr_failed", "failed", 450, 20);
const confirmed = refund("pyr_done", "succeeded", 350, 30);
const page = (data, has_more = false) => ({ object: "list", url: "/v1/refunds", data, has_more });
const config = (options = current) => ({
  version: 1, bindScope: true,
  sources: [{ id, connection: { connectedAccount: "acct_scope" }, options }],
});
const matches = code => error => error.code === code && error.id === id;

function script(steps) {
  let calls = 0;
  return {
    calls: () => calls,
    dependencies: {
      env: { STRIPE_SECRET_KEY: "synthetic_identifiers" }, clock: () => now * 1000,
      async fetchImpl(url, init) {
        const step = steps[calls++];
        assert(step, "unexpected scripted read");
        assert.equal(url.origin, "https://api.stripe.com");
        assert.equal(init.method, "GET");
        assert.equal(init.headers["stripe-account"], "acct_scope");
        assert.equal(init.headers.authorization, "Basic " + Buffer.from("synthetic_identifiers:").toString("base64"));
        assert.equal(url.pathname, step.path);
        assert.deepEqual(Object.fromEntries(url.searchParams), step.query);
        return Response.json(step.body ?? {}, { status: step.status ?? 200 });
      },
    },
  };
}

function lookup(options, body = charge) {
  return options.paymentIntent ? {
    path: "/v1/charges", query: { payment_intent: "pi_scope", limit: "50" },
    body: { object: "list", url: "/v1/charges", has_more: false, data: [body] },
  } : { path: "/v1/charges/py_scope", query: {}, body };
}
const firstPage = body => ({ path: "/v1/refunds", query: { charge: "py_scope", limit: "32" }, body });
const secondPage = (options, body) => ({
  path: "/v1/refunds", body,
  query: { charge: "py_scope", limit: options.mode ? "30" : "32", starting_after: "pyr_failed" },
});
const steps = options => [lookup(options), firstPage(page([pending, failed], true)), secondPage(options, page([confirmed]))];

async function findings(batch) {
  const tool = batch.registry.get(name);
  assert.deepEqual(tool.descriptor.inputSchema.properties, {});
  const signal = new AbortController().signal;
  const reply = await tool.invoke({}, signal);
  assert(!reply.isError);
  assert.doesNotMatch(JSON.stringify([tool.descriptor, reply]), /py_scope|pyr_wait|pyr_failed|pyr_done|pi_scope|acct_scope|synthetic_identifiers/);
  assert.equal((await tool.invoke({ chargeId: "other" }, signal)).isError, true);
  return reply.structuredContent.findings;
}

const currentAnswer = {
  mode: "refunds_only", currency: "usd", capturedMinor: 1000, coverage: "complete", interruption: null,
  confirmedMinor: 350, pendingMinor: 200, observedConfirmedMinor: 350, observedPendingMinor: 200,
  exposure: { afterPendingMinor: 550, afterPendingAndActionMinor: 550, remainingCaptureMinor: 450,
    aboveApprovalIfPendingMinor: null, aboveApprovalIfAllMinor: null, fewestToExceedApproval: null },
  requiresActionIds: [], unknownIds: [],
  rows: [
    { id: "r14da37b073ccd53", amountMinor: 450, state: "failed" },
    { id: "r2c2dde45e3d0d38", amountMinor: 200, state: "pending" },
    { id: "re6d6ad9a0e20984", amountMinor: 350, state: "confirmed" },
  ],
};

test("current refund identifiers accept py_ and pyr_ through direct and PaymentIntent reads", async () => {
  for (const options of [current, { mode: "refunds_only", live: false, paymentIntent: "pi_scope" }]) {
    const host = script(steps(options));
    const result = await findings(await collectBatch(config(options), host.dependencies));
    assert.deepEqual(result.query, { chargeId: "c0d69fd5753280e2", asOf: now });
    assert.deepEqual(result.answer, currentAnswer);
    assert.equal(host.calls(), 3);
  }
});

test("approval reconciliation retains its contract for py_ and pyr_ identifiers", async () => {
  const { id: _chargeId, ...intentOptions } = reconciliation;
  for (const options of [reconciliation, { ...intentOptions, paymentIntent: "pi_scope" }]) {
    const host = script(steps(options));
    const result = await findings(await collectBatch(config(options), host.dependencies));
    assert.deepEqual(result.query, { chargeId: "sale", asOf: now });
    assert.deepEqual(result.answer, {
      decision: "below", currency: "usd", capturedMinor: 1000, approvedMinor: 600,
      confirmedMinor: 350, pendingMinor: 200, confirmedMinusApprovedMinor: -250, uncoveredMinor: 50,
      exposure: { afterPendingMinor: 550, afterPendingAndActionMinor: 550, remainingCaptureMinor: 450,
        aboveApprovalIfPendingMinor: 0, aboveApprovalIfAllMinor: 0, fewestToExceedApproval: null },
      approvedIds: ["approval"], confirmedIds: ["re6d6ad9a0e20984"], pendingIds: ["r2c2dde45e3d0d38"], issues: [],
    });
    assert.equal(host.calls(), 3);
  }
});

test("new charge prefixes still reject other resources and malformed selectors before reads", async () => {
  const host = script([]);
  for (const options of [current, reconciliation]) {
    for (const value of ["pi_scope", "re_scope", "pyr_scope", "tr_scope", "py_", "ch_", "py_a/b",
      "py_a?x=1", "py_a#x", "py_a%2fb", " py_scope", "py_" + "a".repeat(129)]) {
      await assert.rejects(preflight(config({ ...options, id: value }), host.dependencies), matches("invalid_config"));
    }
  }
  assert.equal(host.calls(), 0);
});

test("new refund prefixes still reject malformed IDs in both contracts", async () => {
  for (const options of [current, reconciliation]) {
    for (const value of ["py_refund", "ch_refund", "pi_refund", "pyr_", "re_", "pyr_a/b", "pyr_a%2fb", "pyr_" + "a".repeat(129)]) {
      const host = script([lookup(options), firstPage(page([{ ...confirmed, id: value }]))]);
      await assert.rejects(collectBatch(config(options), host.dependencies), matches("invalid_observation"));
      assert.equal(host.calls(), 2);
    }
  }
});

test("py_ and pyr_ keep exact charge, currency, mode, authorization and duplicate checks", async () => {
  for (const options of [current, reconciliation]) {
    for (const body of [{ ...charge, id: "py_other" }, { ...charge, livemode: true }]) {
      const host = script([lookup(options, body)]);
      await assert.rejects(collectBatch(config(options), host.dependencies), matches("invalid_observation"));
      assert.equal(host.calls(), 1);
    }
    for (const body of [page([{ ...confirmed, charge: "py_other" }]), page([{ ...confirmed, charge: "ch_scope" }]),
      page([{ ...confirmed, currency: "eur" }]), page([pending])]) {
      const host = script([lookup(options), firstPage(page([pending, failed], true)), secondPage(options, body)]);
      await assert.rejects(collectBatch(config(options), host.dependencies), matches("invalid_observation"));
      assert.equal(host.calls(), 3);
    }
    const denied = script([lookup(options), firstPage(page([pending, failed], true)),
      { ...secondPage(options, {}), status: 403 }]);
    await assert.rejects(collectBatch(config(options), denied.dependencies), matches("access_denied"));
    assert.equal(denied.calls(), 3);
  }
  const options = { mode: "refunds_only", live: false, paymentIntent: "pi_scope" };
  const foreign = script([lookup(options, { ...charge, payment_intent: "pi_other" })]);
  await assert.rejects(collectBatch(config(options), foreign.dependencies), matches("invalid_observation"));
  assert.equal(foreign.calls(), 1);
});

test("encrypted replay keeps py_ and pyr_ evidence without provider reads or credentials", async t => {
  const directory = await mkdtemp(join(tmpdir(), "refund-identifiers-"));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const key = randomBytes(32).toString("hex");
  const host = script(steps(current));
  host.dependencies.env.HUGR_MCP_HISTORY_KEY = key;
  const selection = { ...config(), history: { directory, snapshotTtlSeconds: 300 } };
  const original = await findings(await collectBatch(selection, host.dependencies));
  assert.deepEqual(original.answer, currentAnswer);
  const offline = { clock: host.dependencies.clock, env: { HUGR_MCP_HISTORY_KEY: key } };
  assert.deepEqual(await findings(await replayBatch(selection, offline)), original);
  const changedAccount = structuredClone(selection);
  changedAccount.sources[0].connection.connectedAccount = "acct_other";
  await assert.rejects(replayBatch(changedAccount, offline), error => error.code === "snapshot_mismatch");
  assert.equal(host.calls(), 3);
});
