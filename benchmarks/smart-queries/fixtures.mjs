// Synthetic provider responses only. Exercise the normal option parsers,
// collectors and analyzers before exposing the read-only MCP tools.
import { tasks } from "../../packages/runtime/providers/tasks/index.mjs";
import { bindTask, collectTask } from "../../packages/runtime/providers/tasks/bind.mjs";

const examples = {};
for (const group of ["vercel", "supabase", "stripe", "pagerduty", "sentry", "cloudflare", "aws-metrics", "aws-records"]) {
  const module = await import("../../packages/runtime/providers/tasks/" + group + ".examples.mjs");
  Object.assign(examples, module.tasks);
}

export async function fixtureRegistry(item, change = () => {}) {
  const registry = new Map();
  for (const { id } of item.plan.steps) {
    const entry = tasks.get(id);
    const { now, options, mock } = examples[id];
    const input = structuredClone(options);
    change(id, input);
    const io = {
      now, region: "us-east-1", accountId: "123456789012",
      aws: (service, operation, input) => mock({ service, operation, input }),
      get: (path, query = {}) => mock({ path, query }),
    };
    const data = await collectTask({ id, entry, kind: entry.kind, options: entry.config.parse(input), connection: {} }, io);
    registry.set(entry.name, { ...bindTask(id, entry, data), snapshot: { startedAt: now, validUntil: Infinity } });
  }
  return registry;
}
