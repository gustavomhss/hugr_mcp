import assert from "node:assert/strict";
import test from "node:test";
import { createHash, randomBytes } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { collectBatch, preflight, replayBatch } from "./session.mjs";
import { CollectionFailure } from "./transport.mjs";

const id = "stripe/ops_charge_refund_resolver";
const name = "stripe_refund_reconciliation";
const now = 1700000000;
const charge = {
  object: "charge", id: "ch_one", currency: "usd", livemode: false, created: now - 90,
  amount_captured: 1000, captured: true, payment_intent: "pi_order", status: "succeeded",
};
const options = { mode: "refunds_only", live: false, id: charge.id };
const config = (selection = options) => ({ version: 1, bindScope: true, sources: [{ id, options: selection }] });
const row = (id, status, amount) => ({
  object: "refund", id, charge: charge.id, currency: "usd", created: now - 20, status, amount,
});
const one = row("re_done", "succeeded", 300);
const two = row("re_wait", "pending", 200);
const page = (data, has_more = false) => ({ object: "list", url: "/v1/refunds", data, has_more });
const matches = code => e => e.code === code && e.id === id;
const requests = [];
function host(pages, current = charge) {
  let i = 0;
  return {
    env: { STRIPE_SECRET_KEY: "test_only" }, clock: () => now * 1000,
    async fetchImpl(url, init) {
      assert.equal(url.origin, "https://api.stripe.com");
      assert.equal(init.method, "GET");
      requests.push(url.pathname);
      if (url.pathname === "/v1/charges/ch_one") return Response.json(current);
      if (url.pathname === "/v1/charges") {
        assert.equal(url.searchParams.get("payment_intent"), "pi_order");
        return Response.json({ ...page([current]), url: "/v1/charges" });
      }
      assert.equal(url.pathname, "/v1/refunds");
      assert.equal(url.searchParams.get("charge"), charge.id);
      const response = pages[i++];
      if (response instanceof Error) throw response;
      if (typeof response === "number") return new Response("", { status: response });
      return Response.json(response);
    },
  };
}
async function result(batch) {
  const tool = batch.registry.get(name);
  assert.deepEqual(tool.descriptor.inputSchema.properties, {});
  const signal = new AbortController().signal;
  const reply = await tool.invoke({}, signal);
  assert(!reply.isError);
  assert.doesNotMatch(JSON.stringify([reply, tool.descriptor]), /ch_one|pi_order|re_done|re_wait|test_only/);
  assert.equal((await tool.invoke({ chargeId: "other" }, signal)).isError, true);
  return reply.structuredContent.findings;
}
async function answer(pages) {
  return (await result(await collectBatch(config(), host(pages)))).answer;
}

test("a charge alone and a PaymentIntent give the same current evidence without an approval claim", async () => {
  const pages = [page([one, two], true), page([row("re_declined", "failed", 1000),
    row("re_action", "requires_action", 90), row("re_void", "canceled", 600)])];
  const expected = await result(await collectBatch(config(), host(pages)));
  const intent = config({ mode: "refunds_only", live: false, paymentIntent: "pi_order" });
  assert.deepEqual(await result(await collectBatch(intent, host(pages))), expected);
  assert.equal(expected.query.asOf, now);
  const a = expected.answer;
  assert.equal(a.coverage, "complete");
  assert.equal(a.confirmedMinor, 300);
  assert.equal(a.pendingMinor, 200);
  assert.equal(a.capturedMinor, 1000);
  assert.equal(a.currency, "usd");
  assert.equal(a.rows.length, 5);
  assert(!("approvedMinor" in a) && !("uncoveredMinor" in a));
  assert.deepEqual(a.requiresActionIds, ["r" + createHash("sha256").update("re_action").digest("hex").slice(0, 15)]);
  assert.deepEqual(await answer([page([...pages[1].data, two, one])]), a);
});

test("a verified empty list is zero, unknown states and excessive sums withhold final totals", async () => {
  const empty = await answer([page([])]);
  assert.equal(empty.coverage, "complete");
  assert.equal(empty.confirmedMinor, 0);
  assert.equal(empty.pendingMinor, 0);
  for (const status of [null, "new_status"]) {
    const a = await answer([page([one, row("re_uncertain", status, 200)])]);
    assert.equal(a.coverage, "partial");
    assert.equal(a.unknownIds.length, 1);
    assert.equal(a.observedConfirmedMinor, 300);
    assert.equal(a.confirmedMinor, null);
    assert.equal(a.pendingMinor, null);
  }
  const inconsistent = await answer([page([one, { ...two, amount: 701 }])]);
  assert.equal(inconsistent.coverage, "inconsistent");
  assert.equal(inconsistent.confirmedMinor, null);
  assert.equal(inconsistent.pendingMinor, null);
});

test("only a validated prefix can survive an interrupted listing", async () => {
  for (const [error, reason] of [[429, "rate_limited"], [503, "upstream_failed"],
    [new CollectionFailure("timeout"), "timeout"]]) {
    await assert.rejects(answer([error]), matches(reason));
    const a = await answer([page([one], true), error]);
    assert.equal(a.coverage, "partial");
    assert.equal(a.interruption, reason);
    assert.equal(a.confirmedMinor, null);
    assert.equal(a.pendingMinor, null);
    assert.equal(a.observedConfirmedMinor, 300);
    assert.equal(a.observedPendingMinor, 0);
  }
  for (const [error, reason] of [[403, "access_denied"], [404, "not_found"]]) {
    await assert.rejects(answer([page([one], true), error]), matches(reason));
  }
});

test("cross-charge pages, duplicate refunds, malformed cursors and wrong modes fail closed", async () => {
  for (const next of [page([one]), page([{ ...one, amount: 400 }]), page([]), page([], true),
    page([{ ...two, charge: "ch_two" }]), page([{ ...two, currency: "eur" }]),
    page([{ ...two, created: now + 1 }]), page([{ ...two, created: charge.created - 1 }]),
    page([{ ...two, amount: 0.1 }]), { ...page([two]), url: "/other" }]) {
    await assert.rejects(answer([page([one], true), next]), matches("invalid_observation"));
  }
  for (const bad of [{ livemode: true }, { id: "ch_other" }, { captured: false }, { status: "pending" }, { status: "failed" }]) {
    await assert.rejects(collectBatch(config(), host([], { ...charge, ...bad })), matches("invalid_observation"));
  }
  const before = requests.length;
  for (const extra of [{ requests: [] }, { capturedAt: 1 }, { paymentIntent: "pi_order" }, { live: undefined }]) {
    await assert.rejects(preflight(config({ ...options, ...extra }), host([])), matches("invalid_config"));
  }
  assert.equal(requests.length, before);
});

test("32 items and 32 provider requests are separate hard bounds", async () => {
  const rows = Array.from({ length: 32 }, (_, i) => row("re_" + i, "succeeded", 1));
  const full = await answer([page(rows)]);
  assert.equal(full.confirmedMinor, 32);
  const capped = await answer([page(rows, true)]);
  assert.equal(capped.interruption, "row_limit");
  assert.equal(capped.observedConfirmedMinor, 32);
  assert.equal(capped.confirmedMinor, null);
  const before = requests.length;
  const many = await answer(rows.map(r => page([r], true)));
  assert.equal(requests.length - before, 32);
  assert.equal(many.interruption, "read_limit");
  assert.equal(many.observedConfirmedMinor, 31);
  assert.equal(many.confirmedMinor, null);
});

test("encrypted replay preserves partial evidence without additional provider access", async t => {
  const directory = await mkdtemp(join(tmpdir(), "refund-only-"));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const key = randomBytes(32).toString("hex");
  const deps = host([page([one], true), 429]);
  deps.env.HUGR_MCP_HISTORY_KEY = key;
  const selection = { ...config(), history: { directory, snapshotTtlSeconds: 300 } };
  const first = await result(await collectBatch(selection, deps));
  assert.equal(first.answer.interruption, "rate_limited");
  const offline = await replayBatch(selection, { clock: deps.clock, env: { HUGR_MCP_HISTORY_KEY: key } });
  assert.deepEqual(await result(offline), first);
});
