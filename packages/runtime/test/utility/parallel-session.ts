import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { CallToolResultSchema } from "@modelcontextprotocol/sdk/types.js";
import { strict as assert } from "node:assert";
import { setImmediate } from "node:timers/promises";
import type { LocalTool } from "../../src/registry.js";
import { createLocalServer } from "../../src/server.js";
import { releaseHealthPilot, restDeploymentPilot } from "./delivery.js";
import { replay } from "./replay.js";
import * as vercel from "./vercel-rest.js";
import * as sentry from "./sentry-rest.js";
import { issuingPilot, stripeCases, stripePolicy } from "./stripe-rest.js";
import { timelinePilot } from "./timeline.js";
import { mapping, incidentArgs, timelineCases } from "./timeline-cases.js";

// One isolated SDK session and the existing runtime's default admission limit.
// Yield once per invocation to make overlap observable without stopwatch tests.
export async function parallelSession() {
  const stripe = replay(stripeCases.twoPages.reads);
  const checks = replay(vercel.cases.aliasTimeout);
  const health = replay(sentry.cases.higher);
  const pd = replay(timelineCases.later.pd), series = replay(timelineCases.later.sentry);
  const calls = [
    { tool: issuingPilot(stripe, stripePolicy, "composite"), args: { id: stripeCases.twoPages.id }, answer: "LINKED" },
    { tool: restDeploymentPilot(checks, vercel.policy, "composite"), args: vercel.args, answer: "BLOCK/unavailable" },
    { tool: releaseHealthPilot(health, sentry.policy, "composite"), args: sentry.args, answer: "higher_crash_rate" },
    { tool: timelinePilot(pd, series, mapping, "composite"), args: incidentArgs, answer: "elevated_hour_after_change" },
  ];
  let active = 0, peak = 0;
  const registry = new Map<string, LocalTool>();
  for (const { tool } of calls) {
    registry.set(tool.descriptor.name, {
      ...tool,
      async invoke(raw, signal) {
        peak = Math.max(peak, ++active);
        try {
          await setImmediate();
          return await tool.invoke(raw, signal);
        } finally { active--; }
      },
    });
  }
  const server = createLocalServer(registry);
  const client = new Client({ name: "offline-parallel", version: "1" });
  const [local, remote] = InMemoryTransport.createLinkedPair();
  try {
    await server.connect(remote);
    await client.connect(local);
    const { tools } = await client.listTools();
    assert.deepEqual(tools.map(t => t.name).sort(), [...registry.keys()].sort());
    const results = await Promise.all(calls.map(async ({ tool, args }) => {
      const name = tool.descriptor.name;
      return CallToolResultSchema.parse(await client.callTool({ name, arguments: args }));
    }));
    const answers = results.map((r, i) => {
      assert(!r.isError);
      assert.equal(r.structuredContent?.answer, calls[i]!.answer);
      assert.deepEqual(r.content, [{ type: "text", text: JSON.stringify(r.structuredContent) }]);
      return { tool: calls[i]!.tool.descriptor.name, answer: r.structuredContent?.answer };
    });
    const reads = [stripe, checks, health, pd, series].reduce((n, s) => n + s.verify(), 0);
    assert.equal(peak, calls.length);
    return { peak, reads, answers };
  } finally {
    await client.close();
    await server.close();
  }
}
