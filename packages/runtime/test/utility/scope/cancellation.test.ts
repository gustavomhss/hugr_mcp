import { setImmediate } from "node:timers/promises";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { CallToolResultSchema } from "@modelcontextprotocol/sdk/types.js";
import { expect, it } from "vitest";
import { createLocalServer, DEFAULT_MAX_ACTIVE } from "../../../src/server.js";
import { build } from "../operations/runner.js";
import { replay } from "../replay.js";
import { targets } from "./targets.js";

function gate() {
  let release!: () => void;
  const wait = new Promise<void>(resolve => { release = resolve; });
  return { wait, release };
}

// Cancel one SDK request after all four have entered their readers. Delay the
// cancelled reader's return to exercise admission while its work is unsettled.
it.each(targets)("isolates cancellation and recovers the occupied slot for $id", async target => {
  const index = targets.indexOf(target);
  const cancelled = gate(), peers = gate();
  let readerSignal: AbortSignal | undefined;
  const calls = Array.from({ length: DEFAULT_MAX_ACTIVE }, (_, i) => {
    const item = targets[(index + i) % targets.length]!;
    const scenario = item.fixture.cases[0]!;
    const entered = gate();
    // The interrupted request consumes the first script step only. Its retry
    // must start over with no continuation from the cancelled request.
    const script = i === 0 ? [scenario.reads[0]!, ...scenario.reads] : scenario.reads;
    const source = replay(script);
    const read = source.get;
    source.get = async (path, query, signal?: AbortSignal) => {
      if (!i && !readerSignal) readerSignal = signal;
      const value = await read(path, query);
      entered.release();
      await (i === 0 ? cancelled : peers).wait;
      return value;
    };
    const tool = build(item, source, "concise");
    const request = { name: tool.descriptor.name, arguments: scenario.args };
    return { tool, request, entered, source, script, expected: scenario.expected };
  });
  const server = createLocalServer(new Map(calls.map(c => [c.request.name, c.tool])));
  const client = new Client({ name: "cancellation-check", version: "1" });
  const [local, remote] = InMemoryTransport.createLinkedPair();
  const controller = new AbortController();
  const first = calls[0]!;
  const invoke = (c: typeof first, signal?: AbortSignal) =>
    client.callTool(c.request, CallToolResultSchema, { signal });
  try {
    await server.connect(remote);
    await client.connect(local);
    const pending = invoke(first, controller.signal);
    const neighbours = Promise.all(calls.slice(1).map(c => invoke(c)));
    await Promise.all(calls.map(c => c.entered.wait));
    controller.abort("cancel-one");
    await expect(pending).rejects.toThrow(/cancel-one/);
    expect(await invoke(first)).toMatchObject({
      isError: true, content: [{ type: "text", text: '{"error":"busy"}' }],
    });
    expect(readerSignal?.aborted).toBe(true);
    cancelled.release();
    await setImmediate();
    const retry = await invoke(first);
    expect(retry).toMatchObject({ structuredContent: { answer: first.expected } });
    peers.release();
    const results = await neighbours;
    results.forEach((result, i) => {
      expect(result).toMatchObject({ structuredContent: { answer: calls[i + 1]!.expected } });
    });
    for (const c of calls) expect(c.source.verify()).toBe(c.script.length);
  } finally {
    cancelled.release();
    peers.release();
    try { await client.close(); } finally { await server.close(); }
  }
});
