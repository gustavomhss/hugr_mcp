import { strict as assert } from "node:assert";
import { setImmediate } from "node:timers/promises";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { CallToolResultSchema } from "@modelcontextprotocol/sdk/types.js";
import { createLocalServer, DEFAULT_MAX_ACTIVE } from "../../../src/server.js";
import { pilot } from "../delivery.js";
import { replay } from "../replay.js";
import { targets, type Target } from "./targets.js";

type Mode = "composite" | "batch";

export function build(target: Target, source: ReturnType<typeof replay>, mode: Mode) {
  const { adapter, id, fixture, description } = target;
  const scope = adapter.policy.parse(fixture.host);
  const name = (mode === "composite" ? "inspect_" : "read_") + id.replace(/[-/]/g, "_");
  return pilot(name, description, adapter.request, async (args, signal) => {
    const evidence = await adapter.read(source, scope, args, signal);
    if (mode === "batch") return { answer: null, evidence };
    const display = adapter.review(scope, args, evidence);
    if (!display) throw Error("Collector produced invalid evidence");
    return { answer: display.answer, evidence };
  });
}

// Bind one script per target and invocation. The evaluator and expected answer
// are kept on the client. Only the composite also runs the evaluator on the server.
async function runArm(index: number, mode: Mode) {
  let active = 0, peak = 0;
  const calls = targets.map(target => {
    const scenario = target.fixture.cases[index]!;
    const source = replay(scenario.reads);
    const tool = build(target, source, mode);
    const invoke = tool.invoke.bind(tool);
    tool.invoke = async (args, signal) => {
      peak = Math.max(peak, ++active);
      try {
        // Expose overlap deterministically, without timing real or simulated I/O.
        await setImmediate();
        return await invoke(args, signal);
      } finally { active--; }
    };
    return { target, scenario, source, tool };
  });

  // Every session retains the normal four-call limit. Finish discovery on
  // both before dispatching so groups start together with independent readers.
  const sessions = [];
  for (let i = 0; i < calls.length; i += DEFAULT_MAX_ACTIVE) {
    const group = calls.slice(i, i + DEFAULT_MAX_ACTIVE);
    const server = createLocalServer(new Map(group.map(({ tool }) => [tool.descriptor.name, tool])));
    const client = new Client({ name: "offline-operations", version: "1" });
    sessions.push({ server, client, group });
  }
  try {
    await Promise.all(sessions.map(async ({ server, client, group }) => {
      const [local, remote] = InMemoryTransport.createLinkedPair();
      await server.connect(remote);
      await client.connect(local);
      const { tools } = await client.listTools();
      assert.deepEqual(tools.map(t => t.name).sort(), group.map(c => c.tool.descriptor.name).sort());
    }));
    const rows = await Promise.all(sessions.flatMap(({ client, group }) => group.map(async call => {
      const { target, source, scenario, tool } = call;
      const name = tool.descriptor.name;
      const label = target.id + "/" + scenario.name + "/" + mode;
      const result = CallToolResultSchema.parse(await client.callTool({ name, arguments: scenario.args }));
      const reads = source.verify();
      assert(!result.isError && result.structuredContent, label);
      const { answer, evidence } = result.structuredContent;
      assert.deepEqual(result.content, [{ type: "text", text: JSON.stringify(result.structuredContent) }], label);
      assert(!JSON.stringify(result).includes("private-fixture"), label);
      const display = target.adapter.review(target.fixture.host, scenario.args, evidence);
      assert(display, label);
      assert.equal(display.answer, scenario.expected, label);
      assert.equal(answer, mode === "batch" ? null : display.answer, label);
      return { target: target.id, scenario: scenario.name, display, reads, evidence,
        bytes: Buffer.byteLength(JSON.stringify(result.content)) };
    })));
    assert.equal(peak, calls.length, "all targets should overlap across isolated sessions");
    return { rows, peak, sessions: sessions.length };
  } finally {
    await Promise.all(sessions.map(async ({ client, server }) => {
      try { await client.close(); } finally { await server.close(); }
    }));
  }
}

export async function compare(index: number) {
  const composite = await runArm(index, "composite");
  const batch = await runArm(index, "batch");
  const cases = composite.rows.map(({ target, scenario, display, reads, evidence, bytes }, i) => {
    const control = batch.rows[i]!;
    assert.deepEqual(control.display, display, target);
    assert.deepEqual(control.evidence, evidence, target);
    assert.equal(control.reads, reads, target);
    return { target, scenario, display, readsPerArm: reads, contentBytes: { composite: bytes, batch: control.bytes } };
  });
  return { peak: composite.peak, sessions: composite.sessions, cases };
}
