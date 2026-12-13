// Test-only boundary adapters. This file is bundled outside the shipped archive.
import assert from "node:assert/strict";
import childProcess from "node:child_process";
import { appendFileSync } from "node:fs";
import { syncBuiltinESMExports } from "node:module";
import { isAbsolute } from "node:path";
import { promisify } from "node:util";
import { refundTask } from "./refund-task.mjs";
import { tasks as metrics } from "../providers/aws-metrics.tasks.mjs";
import { tasks as records } from "../providers/aws-records.tasks.mjs";
import { tasks as cloudflare } from "../providers/cloudflare.tasks.mjs";
import { tasks as pagerduty } from "../providers/pagerduty.tasks.mjs";
import { tasks as sentry } from "../providers/sentry.tasks.mjs";
import { tasks as stripe } from "../providers/stripe.tasks.mjs";
import { tasks as supabase } from "../providers/supabase.tasks.mjs";
import { tasks as vercel } from "../providers/vercel.tasks.mjs";
import { tasks as fixedMetrics } from "../providers/tasks/aws-metrics.examples.mjs";
import { tasks as fixedRecords } from "../providers/tasks/aws-records.examples.mjs";
import { tasks as fixedCloudflare } from "../providers/tasks/cloudflare.examples.mjs";
import { tasks as fixedPagerduty } from "../providers/tasks/pagerduty.examples.mjs";
import { tasks as fixedSentry } from "../providers/tasks/sentry.examples.mjs";
import { tasks as fixedStripe } from "../providers/tasks/stripe.examples.mjs";
import { tasks as fixedSupabase } from "../providers/tasks/supabase.examples.mjs";
import { tasks as fixedVercel } from "../providers/tasks/vercel.examples.mjs";

const tasks = new Map([["stripe/ops_charge_refund_resolver", refundTask]]);
for (const group of [metrics, records, cloudflare, pagerduty, sentry, stripe, supabase, vercel,
  fixedMetrics, fixedRecords, fixedCloudflare, fixedPagerduty, fixedSentry, fixedStripe, fixedSupabase, fixedVercel]) {
  for (const [id, task] of Object.entries(group)) {
    assert(!tasks.has(id), "Duplicate test task");
    tasks.set(id, task);
  }
}
assert.equal(tasks.size, 108);
assert.equal(process.env.PATH, "");
assert.equal(process.env.NODE_OPTIONS, undefined);
assert.equal(process.env.NODE_PATH, undefined);
const task = tasks.get(process.env.TEST_PROVIDER_TASK);
assert(task, "Unknown test task");
const phase = process.env.TEST_PROVIDER_PHASE;
assert(["collect", "offline", "replay"].includes(phase));
const trace = process.env.TEST_PROVIDER_TRACE;
assert(isAbsolute(trace));
const prefix = process.env.TEST_PROVIDER_TASK.split("/")[0];
const origins = {
  stripe: "api.stripe.com", pagerduty: "api.pagerduty.com", sentry: "sentry.io",
  supabase: "api.supabase.com", vercel: "api.vercel.com", cloudflare: "api.cloudflare.com",
};
Date.now = () => (task.now + (phase === "replay" ? 1 : 0)) * 1000;
function record(kind) {
  const allowed = phase === "collect" && typeof task.mock === "function";
  appendFileSync(trace, JSON.stringify(allowed ? kind : "unexpected") + "\n");
  assert(allowed, "Unexpected provider read");
}
globalThis.fetch = async (url, init) => {
  record("provider");
  assert.equal(url.origin, "https://" + origins[prefix]);
  assert.equal(init.method, "GET");
  assert.equal(init.redirect, "error");
  assert(init.headers.authorization);
  const params = Object.fromEntries(url.searchParams);
  for (const key of Object.keys(params)) {
    const values = url.searchParams.getAll(key);
    if (values.length > 1) params[key] = values;
  }
  const { body, headers } = await task.mock({ path: url.pathname, query: params });
  return Response.json(body, { headers });
};
const execFile = () => { assert.fail("Only the promisified AWS boundary is expected"); };
execFile[promisify.custom] = async (program, args) => {
  const [service, operation] = args;
  record(service === "sts" ? "identity" : "provider");
  assert(prefix.startsWith("aws-"));
  assert.equal(program, "aws");
  const input = JSON.parse(args.at(-1));
  if (service === "sts") {
    assert.equal(operation, "get-caller-identity");
    return { stdout: JSON.stringify({ Account: task.accountId ?? "123456789012" }) };
  }
  return { stdout: JSON.stringify(await task.mock({ service, operation, input })) };
};
childProcess.execFile = execFile;
syncBuiltinESMExports();
