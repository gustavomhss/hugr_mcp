import { strict as assert } from "node:assert";
import { dispatch, invoke } from "./session.js";
import { pilot } from "../delivery.js";
import { replay } from "../replay.js";
import { targets, type Target } from "./targets.js";

type Mode = "composite" | "batch" | "concise";

export function build(target: Target, source: ReturnType<typeof replay>, mode: Mode) {
  const { adapter, id, fixture, description } = target;
  const scope = adapter.policy.parse(fixture.host);
  const name = (mode === "batch" ? "read_" : "inspect_") + id.replace(/[-/]/g, "_");
  const tool = pilot(name, description, adapter.request, async (args, signal) => {
    const evidence = await adapter.read(source, scope, args, signal);
    if (mode === "batch") return { answer: null, evidence };
    const display = adapter.review(scope, args, evidence);
    if (!display) throw Error("Collector produced invalid evidence");
    return { answer: display.answer, evidence };
  });
  if (mode !== "concise") return tool;
  // Same descriptor and structured answer. The host opts into a shorter
  // fallback for clients that retain structuredContent. No public mode change.
  return { ...tool, async invoke(raw: unknown, signal: AbortSignal) {
    const result = await tool.invoke(raw, signal);
    const answer = result.structuredContent?.answer;
    if (result.isError || typeof answer !== "string") return result;
    return { ...result, content: [{ type: "text" as const,
      text: JSON.stringify({ answer, evidence: "See structuredContent.evidence" }) }] };
  } };
}

// Bind one script per target and invocation. The evaluator and expected answer
// are kept on the client. Both composite modes also evaluate on the server.
export async function runArm(index: number, mode: Mode, groupTargets: Target[]) {
  const calls = groupTargets.map(target => {
    const scenario = target.fixture.cases[index]!;
    const source = replay(scenario.reads);
    const tool = build(target, source, mode);
    return { target, scenario, source, tool };
  });

  return dispatch(calls, async (client, call) => {
    const { target, source, scenario, tool } = call;
    const name = tool.descriptor.name;
    const label = target.id + "/" + scenario.name + "/" + mode;
    const { result, cost } = await invoke(client, name, scenario.args);
    const reads = source.verify();
    assert(!result.isError && result.structuredContent, label);
    const { answer, evidence } = result.structuredContent;
    assert.deepEqual(result.structuredContent, { answer, evidence }, label);
    const fallback = mode === "concise"
      ? { answer: scenario.expected, evidence: "See structuredContent.evidence" }
      : result.structuredContent;
    assert.deepEqual(result.content, [{ type: "text", text: JSON.stringify(fallback) }], label);
    const display = target.adapter.review(target.fixture.host, scenario.args, evidence);
    assert(display, label);
    assert.equal(display.answer, scenario.expected, label);
    assert.equal(answer, mode === "batch" ? null : display.answer, label);
    return { target: target.id, scenario: scenario.name, display, reads, evidence,
      cost, resultBytes: cost.resultBytes, bytes: Buffer.byteLength(JSON.stringify(result.content)) };
  });
}

export async function compare(index: number, group = targets, includeConcise = false) {
  const composite = await runArm(index, "composite", group);
  const batch = await runArm(index, "batch", group);
  const concise = includeConcise ? await runArm(index, "concise", group) : undefined;
  const cases = composite.rows.map(({ target, scenario, display, reads, evidence, bytes }, i) => {
    const control = batch.rows[i]!;
    assert.deepEqual(control.display, display, target);
    assert.deepEqual(control.evidence, evidence, target);
    assert.equal(control.reads, reads, target);
    const summary = { target, scenario, display, readsPerArm: reads };
    const contentBytes = { composite: bytes, batch: control.bytes };
    if (!concise) return { ...summary, contentBytes };
    const short = concise.rows[i]!;
    assert.deepEqual(short.display, display, target);
    assert.deepEqual(short.evidence, evidence, target);
    assert.equal(short.reads, reads, target);
    return { ...summary, contentBytes: { ...contentBytes, concise: short.bytes },
      resultBytes: { composite: composite.rows[i]!.resultBytes, batch: control.resultBytes, concise: short.resultBytes } };
  });
  return { peak: composite.peak, sessions: composite.sessions, cases };
}
