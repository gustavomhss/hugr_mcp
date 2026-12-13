// Loaded only by refund-status-smoke.mjs. No real provider access.
import assert from "node:assert/strict";
import { refundTask } from "./refund-task.mjs";
Date.now = () => refundTask.now * 1000;
globalThis.fetch = async (url, init) => {
  assert.equal(url.origin, "https://api.stripe.com");
  assert.equal(init.method, "GET");
  assert.equal(init.headers.authorization, "Basic " + Buffer.from("synthetic:").toString("base64"));
  const { body } = await refundTask.mock({ path: url.pathname, query: Object.fromEntries(url.searchParams) });
  return Response.json(body);
};
