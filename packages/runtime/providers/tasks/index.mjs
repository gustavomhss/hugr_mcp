// Explicit experimental adapters only. No filesystem discovery or credential handling.
import { collectors as metrics } from "./aws-metrics.mjs";
import { collectors as records } from "./aws-records.mjs";
import { collectors as cloudflare } from "./cloudflare.mjs";
import { collectors as pagerduty } from "./pagerduty.mjs";
import { collectors as sentry } from "./sentry.mjs";
import { collectors as stripe } from "./stripe.mjs";
import { collectors as supabase } from "./supabase.mjs";
import { collectors as vercel } from "./vercel.mjs";

export const tasks = new Map();
const names = new Set();
for (const group of [metrics, records, cloudflare, pagerduty, sentry, stripe, supabase, vercel]) {
  for (const [id, task] of Object.entries(group)) {
    if (tasks.has(id) || names.has(task.name) || !["direct", "hybrid", "local"].includes(task.kind)) {
      throw Error("invalid task registration");
    }
    names.add(task.name);
    tasks.set(id, task);
  }
}
