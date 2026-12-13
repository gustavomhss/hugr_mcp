import { strict as assert } from "node:assert";
import type { LocalTool } from "../../../src/registry.js";
import { build, runArm } from "../operations/runner.js";
import { dispatch, invoke } from "../operations/session.js";
import type { Target } from "../operations/targets.js";
import { replay } from "../replay.js";
import { directReads } from "./comparison.js";

// Host-side experiment for clients retaining BOTH parts. Only the fixture
// tools have this contract. Never rewrite a qualified registry envelope.
export function splitTool(target: Target, source: ReturnType<typeof replay>): LocalTool {
  const tool = build(target, source, "composite");
  return { ...tool, async invoke(raw, signal) {
    const result = await tool.invoke(raw, signal);
    if (result.isError) return result;
    const { answer, evidence } = result.structuredContent ?? {};
    assert(typeof answer === "string" && evidence && typeof evidence === "object" && !Array.isArray(evidence));
    return { content: [{ type: "text", text: answer }], structuredContent: { ...evidence } };
  } };
}

export async function compareSplit(index: number, targets: Target[]) {
  const direct = await directReads(index, targets);
  const concise = await runArm(index, "concise", targets);
  const calls = targets.map(target => {
    const scenario = target.fixture.cases[index]!;
    const source = replay(scenario.reads);
    return { target, scenario, source, tool: splitTool(target, source) };
  });
  const split = await dispatch(calls, async (client, { target, scenario, source, tool }) => {
    const { result, cost } = await invoke(client, tool.descriptor.name, scenario.args);
    const reads = source.verify();
    assert(!result.isError && result.structuredContent, target.id);
    const evidence = result.structuredContent;
    const display = target.adapter.review(target.fixture.host, scenario.args, evidence);
    assert.equal(display?.answer, scenario.expected, target.id);
    assert.deepEqual(result, { content: [{ type: "text", text: scenario.expected }], structuredContent: evidence });
    return { cost, reads, evidence, display, target: target.id, scenario: scenario.name };
  });
  assert.deepEqual(split.discovery, concise.discovery);
  const cases = split.rows.map(({ cost, reads, target, scenario, display, evidence }, i) => {
    const control = direct.rows[i]!;
    const short = concise.rows[i]!;
    for (const other of [control, short]) {
      assert.deepEqual(other.evidence, evidence, target);
      assert.deepEqual(other.display, display, target);
      assert.equal(other.reads, reads, target);
    }
    assert.equal(cost.requestBytes, short.cost.requestBytes);
    return { target, scenario, reads, calls: { direct: control.costs, concise: [short.cost], split: [cost] } };
  });
  const discovery = { direct: direct.discovery, concise: concise.discovery, split: split.discovery };
  return { peak: split.peak, sessions: split.sessions, cases, discovery };
}
