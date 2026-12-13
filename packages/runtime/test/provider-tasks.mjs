// Offline operator examples. Only the explicit test adapters below supply records.
// No host files, environment credentials or live transport are accepted.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { refundTask } from "./refund-task.mjs";

const groups = ["aws-metrics", "aws-records", "cloudflare", "pagerduty", "sentry", "stripe", "supabase", "vercel"];
const tasks = new Map([["stripe/ops_charge_refund_resolver", refundTask]]);
for (const group of groups) {
  const { tasks: entries } = await import("../providers/" + group + ".tasks.mjs");
  for (const [id, task] of Object.entries(entries)) {
    assert(!tasks.has(id), "Duplicate task " + id);
    assert(task.question?.trim() && task.requires?.trim(), id);
    tasks.set(id, task);
  }
}
const cases = JSON.parse(await readFile(new URL("../../../evidence/operational-decisions/cases.json", import.meta.url)));
assert.equal(tasks.size, 38);
assert.deepEqual(new Set(tasks.keys()), new Set(cases.map(c => c.id)));

const [target = "--list", ...extra] = process.argv.slice(2);
if (extra.length || !["--all", "--list"].includes(target) && !cases.some(c => c.name === target)) {
  console.error("Use --list, --all or one exact MCP tool name.");
  process.exitCode = 1;
} else if (target === "--list") {
  for (const { id, name } of cases) console.log(name + "\t" + tasks.get(id).question);
} else {
  await import("tsx");
  const { exerciseProvider } = await import("./exercise-provider.mjs");
  for (const { id, name } of cases) {
    if (target !== "--all" && target !== name) continue;
    const task = tasks.get(id);
    const { question, requires, expected } = task;
    const { reads, identityReads, selection, args, findings } = await exerciseProvider({ id, name }, task, expected);
    const demo = { simulatedTask: name, question, requires, selection, arguments: args,
      readsPerCollection: { provider: reads, awsIdentity: identityReads }, findings };
    console.log(JSON.stringify(demo, null, target === "--all" ? 0 : 2));
  }
}
