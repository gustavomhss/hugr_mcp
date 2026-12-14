// Host-only adapter. Pass through the existing read-only CloudWatch collectors,
// never an endpoint, provider argument or credential selected over MCP.
import { z } from "zod";
import { collectBatch } from "../session.mjs";
import { connectionSchema } from "../transport.mjs";
import { tasks } from "../tasks/index.mjs";
import { analysis as rollout, samePopulation } from "./rollout-exposure.mjs";
import { analysisTool } from "./analysis.mjs";

const ids = { rollout: "aws-cloudwatch/get_metric_data", latency: "aws-cloudwatch/get_metric_statistics" };
const source = id => z.strictObject({
  id: z.literal(id), connection: connectionSchema("aws"), options: tasks.get(id).config,
});
const selection = z.strictObject({
  version: z.literal(1),
  population: rollout.inputs.latency.shape.scope.shape.population,
  sources: z.array(z.union(Object.values(ids).map(source))).length(2),
});
function prepare(raw) {
  const { population, sources } = selection.parse(raw);
  const traffic = sources.find(s => s.id === ids.rollout);
  const latency = sources.find(s => s.id === ids.latency);
  if (!traffic || !latency || latency.options.source !== "aws") throw Error("invalid_config");
  const scope = source => ({ ...source.connection, population, metric: source.options.metric });
  const { a, b, metric, versionDimension } = traffic.options;
  if (a === b || metric.Dimensions.some(d => d.Name === versionDimension) ||
      !samePopulation(scope(traffic), scope(latency))) {
    throw Error("scope_mismatch");
  }
  return { population, sources };
}

export function rolloutPlan(raw) {
  prepare(raw);
  // One identity check per source, up to eight paired-data pages and one statistics call.
  return { analysis: rollout.id, providerSources: Object.values(ids), maxProviderReads: 11,
    providerAccess: "not_checked", price: null };
}

export async function collectRollout(raw, deps = {}) {
  const { population, sources } = prepare(raw);
  let providerReads = 0;
  const { registry } = await collectBatch({ version: 1, sources }, {
    ...deps, reserveRead() {
      if (providerReads >= 11) throw Error("read_limit");
      deps.reserveRead?.();
      providerReads++;
    },
  });
  const evidence = {}, observations = {};
  for (const [role, id] of Object.entries(ids)) {
    const { connection, options } = sources.find(s => s.id === id);
    const diagnostic = tasks.get(id).name;
    const tool = registry.get(diagnostic);
    const reply = await tool.invoke({}, deps.signal ?? new AbortController().signal);
    if (reply.isError) throw Error("invalid_report");
    const { answer } = reply.structuredContent.findings;
    observations[role] = { diagnosticSha256: reply.structuredContent.findings.sourceSha256,
      startedAt: tool.snapshot.startedAt };
    const { metric, period, periods, a, b, versionDimension } = options;
    const start = options.start === "latest_closed" ? answer.periods[0].at : options.start;
    evidence[role] = { diagnostic, answer, scope: { ...connection, population, metric, start, period, periods,
      ...(role === "rollout" && { a, b, versionDimension }) } };
  }
  return analysisTool({ version: 1, analysis: rollout.id, bindings: { rollout: "rollout", latency: "latency" },
    sources: evidence }, { mode: "cloudwatch", providerReads, observations });
}
