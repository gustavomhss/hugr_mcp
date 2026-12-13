// Offline operator examples. Only the explicit test adapters below supply records.
// No host files, environment credentials or live transport are accepted.
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { isAbsolute, join } from "node:path";
import { tasks as fixed } from "../providers/tasks/index.mjs";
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

for (const group of groups) {
  const { tasks: entries } = await import("../providers/tasks/" + group + ".examples.mjs");
  for (const [id, task] of Object.entries(entries)) {
    assert(!tasks.has(id) && fixed.has(id), id);
    assert(task.question?.trim() && task.requires?.trim(), id);
    assert.deepEqual(task.query, {});
    tasks.set(id, task);
    const { name, kind, evidenceFields } = fixed.get(id);
    cases.push({ id, name, kind, evidenceFields });
  }
}
const { tools } = JSON.parse(await readFile(new URL("../../../catalog/inventory.json", import.meta.url)));
assert.equal(fixed.size, 70);
assert.equal(tasks.size, 108);
assert.deepEqual(new Set(tasks.keys()), new Set(tools.map(t => t.id)));
assert.equal(new Set(cases.map(c => c.name)).size, 108);
assert(!cases.some(c => tools.some(t => t.mcpName === c.name)));

const [target = "--list", ...extra] = process.argv.slice(2);
const launcher = extra.length === 2 && extra[0] === "--launcher" && isAbsolute(extra[1]) ? extra[1] : undefined;
if ((extra.length && !launcher) || (!["--all", "--list"].includes(target) && !cases.some(c => c.name === target))) {
  console.error("Use --list, --all or one exact MCP tool name, optionally followed by --launcher ABSOLUTE_PATH.");
  process.exitCode = 1;
} else if (target === "--list") {
  for (const { id, name } of cases) console.log(name + "\t" + tasks.get(id).question);
} else {
  await import("tsx");
  const { exerciseProvider } = await import("./exercise-provider.mjs");
  let directory, packaged;
  try {
    if (launcher) {
      directory = await mkdtemp(join(tmpdir(), "provider-task-preload-"));
      const { bundleProviderTaskPreload } = await import("./exercise-provider-launcher.mjs");
      packaged = { launcher, preload: await bundleProviderTaskPreload(directory) };
    }
    async function runCase(entry) {
      const { id, name, kind } = entry;
      const task = tasks.get(id);
      const { question, requires, expected } = task;
      const { reads, identityReads, selection, args, findings, fields } = await exerciseProvider(entry, task, expected, packaged);
      if (kind === "local" || kind === "hybrid") assert(fields.length > 0, name + " must exercise artifact import");
      const demo = { simulatedTask: name, ...(packaged && { packagedLauncher: true, id }),
        ...(kind && { kind, importedFields: fields }), question, requires, selection, arguments: args,
        readsPerCollection: { provider: reads, awsIdentity: identityReads }, findings };
      return JSON.stringify(demo, null, target === "--all" ? 0 : 2);
    }
    // Packaged cases have separate child processes, trace files and snapshot directories.
    // Wait for the entire batch before removing the shared read-only preload, even on failure.
    const selected = cases.filter(entry => target === "--all" || target === entry.name);
    const width = packaged ? 3 : 1;
    for (let i = 0; i < selected.length; i += width) {
      const batch = await Promise.allSettled(selected.slice(i, i + width).map(runCase));
      for (const result of batch) {
        if (result.status === "rejected") throw result.reason;
        console.log(result.value);
      }
    }
  } finally { if (directory) await rm(directory, { recursive: true, force: true }); }
}
