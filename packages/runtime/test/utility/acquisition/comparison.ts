import { strict as assert } from "node:assert";
import { ToolSchema } from "@modelcontextprotocol/sdk/types.js";
import { z } from "zod";
import { errorResult, type LocalTool } from "../../../src/registry.js";
import { runArm } from "../operations/runner.js";
import { dispatch, invoke } from "../operations/session.js";
import type { Target } from "../operations/targets.js";
import { ReadFailure, replay } from "../replay.js";
import { targets as original } from "./targets.js";

const input = z.strictObject({ path: z.string().min(1), query: z.record(z.string(), z.string()) });
const failure = z.strictObject({ reason: z.enum(["timeout", "unavailable", "not_found"]) });

// In-memory scripts only. Replay checks exact path, query and order.
// Send one copy of each JSON observation, omitting the synthetic sentinel.
export function sourceTool(target: Target, source: ReturnType<typeof replay>): LocalTool {
  // Match the input schema projection in delivery.pilot for both catalogs.
  const { properties, required } = z.toJSONSchema(input, { io: "input" });
  const name = "source_" + target.id.replace(/[-/]/g, "_");
  return {
    id: "pilot/" + name,
    descriptor: ToolSchema.parse({
      name, description: "Read one fixture observation by path and query.",
      inputSchema: { type: "object", properties, required, additionalProperties: false },
      annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false },
    }),
    async invoke(raw, signal) {
      signal.throwIfAborted();
      const request = input.safeParse(raw);
      if (!request.success) return errorResult("invalid_arguments");
      try {
        const data = await source.get(request.data.path, request.data.query);
        const text = JSON.stringify(data, (_, v) => v === "private-fixture" ? undefined : v);
        return { content: [{ type: "text", text }] };
      } catch (error) {
        if (!(error instanceof ReadFailure)) throw error;
        return { isError: true, content: [{ type: "text", text: JSON.stringify({ reason: error.reason }) }] };
      }
    },
  };
}

export async function directReads(index: number, targets: Target[]) {
  const calls = targets.map(target => {
    const scenario = target.fixture.cases[index]!;
    const source = replay(scenario.reads);
    return { target, scenario, source, tool: sourceTool(target, source) };
  });
  return dispatch(calls, async (client, { target, scenario, source, tool }) => {
    const { adapter, fixture } = target;
    const costs: Awaited<ReturnType<typeof invoke>>["cost"][] = [];
    // Construct each query on the client from scope, input and observations.
    // The adapter never receives a scripted list of queries.
    const get: typeof source.get = async (path, query = {}) => {
      const { result, cost } = await invoke(client, tool.descriptor.name, { path, query });
      const [item] = result.content;
      assert(item?.type === "text" && result.content.length === 1);
      const value = JSON.parse(item.text);
      if (result.isError) {
        const { reason } = failure.parse(value);
        costs.push(cost);
        throw new ReadFailure(reason);
      }
      costs.push(cost);
      return value;
    };
    const evidence = await adapter.read({ get, verify: source.verify }, adapter.policy.parse(fixture.host),
      scenario.args, new AbortController().signal);
    // Check outside the adapter, even when it normalizes exceptions.
    const reads = source.verify();
    assert.equal(costs.length, reads);
    const display = adapter.review(fixture.host, scenario.args, evidence);
    assert.equal(display?.answer, scenario.expected);
    return { evidence, display, costs, reads };
  });
}

export async function compareAcquisition(index: number, targets = original) {
  const direct = await directReads(index, targets);
  const batch = await runArm(index, "batch", targets);
  const composite = await runArm(index, "composite", targets);
  const concise = await runArm(index, "concise", targets);
  const cases = concise.rows.map((row, i) => {
    const control = direct.rows[i]!;
    const raw = batch.rows[i]!;
    const full = composite.rows[i]!;
    for (const other of [control, raw, full]) {
      assert.deepEqual(other.evidence, row.evidence, row.target);
      assert.deepEqual(other.display, row.display, row.target);
      assert.equal(other.reads, row.reads);
    }
    return {
      target: row.target, scenario: row.scenario, display: row.display, readsPerArm: row.reads,
      contentBytes: { composite: full.bytes, batch: raw.bytes, concise: row.bytes },
      resultBytes: { composite: full.resultBytes, batch: raw.resultBytes, concise: row.resultBytes },
      calls: { direct: control.costs, batch: [raw.cost], composite: [full.cost], concise: [row.cost] },
    };
  });
  const discovery = { direct: direct.discovery, batch: batch.discovery,
    composite: composite.discovery, concise: concise.discovery };
  return { peak: direct.peak, sessions: direct.sessions, cases, discovery };
}
