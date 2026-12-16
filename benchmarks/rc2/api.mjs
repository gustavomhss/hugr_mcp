// Preloaded into both stdio children. Intercept Stripe's HTTP boundary only.
import { appendFileSync, readFileSync } from "node:fs";
import assert from "node:assert/strict";
import nock from "nock";

const { now, rows, denied } = JSON.parse(readFileSync("source.json"));
Date.now = () => now * 1000;
const log = event => appendFileSync("reads.jsonl", JSON.stringify(event) + "\n");
nock.disableNetConnect();
nock.emitter.on("no match", () => log({ unexpected: true }));
function page(uri) {
  const query = new URL(uri, "https://api.stripe.com").searchParams;
  const status = query.get("status");
  const limit = Number(query.get("limit"));
  const after = query.get("starting_after");
  assert.deepEqual([...query.keys()].sort(), ["limit", "price", ...(after ? ["starting_after"] : []), "status"]);
  assert.equal(query.get("price"), "price_A");
  assert(["all", "canceled", "active", "incomplete_expired"].includes(status));
  assert(Number.isInteger(limit) && limit >= 1 && limit <= 100);
  if (denied) {
    log({ status, limit, code: 403 });
    return [403, { error: { type: "invalid_request_error", message: "Denied" } }];
  }
  const selected = rows.filter(row => status === "all" || row.status === status);
  const offset = after ? 1 + selected.findIndex(row => row.id === after) : 0;
  assert(!after || offset > 0);
  const data = selected.slice(offset, offset + limit);
  const has_more = offset + data.length < selected.length;
  log({ status, limit, offset, count: data.length, has_more });
  return [200, { object: "list", url: "/v1/subscriptions", data, has_more }];
}

nock("https://api.stripe.com").persist().get("/v1/subscriptions").query(true).reply(page);
globalThis.fetch = async (url, init) => {
  assert.equal(url.origin, "https://api.stripe.com");
  assert.equal(url.pathname, "/v1/subscriptions");
  assert.equal(init.method, "GET");
  const [status, body] = page(url);
  return Response.json(body, { status });
};
