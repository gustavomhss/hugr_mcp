// Synthetic provider responses only. Exercise the normal option parsers,
// collectors and analyzers before exposing the read-only MCP tools.
import { tasks } from "../../packages/runtime/providers/tasks/index.mjs";
import { bindTask, collectTask } from "../../packages/runtime/providers/tasks/bind.mjs";

import { readFileSync } from "node:fs";
import { reviewBinding } from "../../packages/runtime/providers/composition/review.mjs";

// Independent, fixed operator mappings. Never derive expectations from a
// mutated observation. Array anchors are canonical SHA-256 values.
const anchors = JSON.parse(readFileSync(new URL("./reviews.json", import.meta.url)));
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
    if (item.id === "checkout_mix_review" && id === "cloudflare/incident_triage") {
      // The original monitor example has an earlier interruption outside
      // the authorization window. Include a measured overlap for this case.
      input.observations.interruptions.push({start: now - 60, end: now});
    }
    // The catalog follow-up concerns service A. A third service in the
    // standalone example has an unverified field and belongs to another review.
    if (item.id === "incident_owner_review" && id === "pagerduty/required_field_audit")
      input.services = input.services.filter(s => s.service !== "C");
    const review = { case: item.id, population: "selected", anchors: structuredClone(anchors[id]) };
    change(id, input, review);
    const io = {
      now, region: "us-east-1", accountId: "123456789012",
      aws: (service, operation, input) => mock({ service, operation, input }),
      get: (path, query = {}) => mock({ path, query }),
    };
    const data = await collectTask({ id, entry, kind: entry.kind, options: entry.config.parse(input), connection: {} }, io);
    const binding = reviewBinding(id, review, input, io, data);
    registry.set(entry.name, { ...bindTask(id, entry, data),
      snapshot: { startedAt: now, validUntil: Infinity, review: binding } });
  }
  return registry;
}
