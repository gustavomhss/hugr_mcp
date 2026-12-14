import assert from "node:assert/strict";
import { test } from "node:test";
import { allCompositions, compositionRegistry, fixedCompositionRegistry } from "./composition/index.mjs";
import { deepCatalog } from "./composition/deep.mjs";
import { fixtureRegistry } from "../../../benchmarks/smart-queries/fixtures.mjs";
import { classify, compare } from "../../../benchmarks/smart-queries/compare.mjs";

const catalog = deepCatalog();
async function call(registry, tool, args = {}) {
  const result = await registry.get("smart_query_" + tool).invoke(args, new AbortController().signal);
  assert.equal(result.isError, undefined, result.content[0].text);
  assert.deepEqual(JSON.parse(result.content[0].text), result.structuredContent);
  return result.structuredContent.findings;
}

test("fifteen distinct multi-source templates with portable plans", () => {
  assert.equal(catalog.length, 15);
  const entries = allCompositions();
  assert.equal(new Set(entries.map(entry => entry.id)).size, entries.length);
  assert.equal(new Set(entries.map(entry => entry.plan.steps.map(s => s.id).sort().join(","))).size, entries.length);
  for (const { plan } of catalog) {
    assert.equal(plan.version, 2);
    assert.ok(plan.steps.length >= 3 && plan.steps.length <= 6);
    assert.ok(plan.steps.every(step => !step.args));
    assert.ok(plan.align.length > 0);
  }
});

for (const item of catalog) test("multi-source collection and replay for " + item.id, async () => {
  const selected = await fixtureRegistry(item);
  const registry = compositionRegistry(selected);
  const request = { template: item.id };
  const { available, example } = await call(registry, "catalog", request);
  assert.ok(available.some(entry => entry.template === item.id));
  assert.deepEqual(example, item.plan);
  const report = await call(registry, "validate", request);
  assert.equal(report.valid, true, JSON.stringify(report));
  const result = await call(registry, "run", request);
  assert.equal(result.outcome, "observed", JSON.stringify(result));
  assert.equal(result.planSha256, report.planSha256);
  assert.equal(result.question, item.question);
  assert.deepEqual(result.evidence.map(entry => entry.id), item.plan.steps.map(step => step.id));
  assert.deepEqual(await call(fixedCompositionRegistry(selected, request), "saved"), result);
});

async function modified(template, change) {
  const selected = await fixtureRegistry(catalog.find(item => item.id === template), change);
  return call(compositionRegistry(selected), "run", { template });
}

test("a positive and a negative partition delta must actually cancel", async () => {
  const result = await modified("partition_cutover", (id, options) => {
    if (id === "supabase/storage_compliance_snapshot") options.observed.parts[1].bytes++;
  });
  assert.equal(result.outcome, "not_observed");
  assert.equal(result.evidence[0].checks.find(check => check.aggregate === "sum").actual, 1);
});

test("two possible losses cannot be bound to a single warning", async () => {
  const result = await modified("dispute_evidence_gaps", (id, options) => {
    if (id === "stripe/dispute_portfolio_review") options.revisions.at(-1).status = "lost";
  });
  assert.equal(result.evidence[0].checks[1].matches, 2);
  assert.equal(result.aligned.at(-1).matched, false);
  assert.equal(result.outcome, "inconclusive");
});

test("a rehearsal without a regression blocks the dependent pool evaluation", async () => {
  const result = await modified("recovery_handoff", (id, options) => {
    if (id === "pagerduty/workflow_finder") options.after.steps = options.before.steps;
  });
  assert.equal(result.outcome, "inconclusive");
  assert.deepEqual(result.blocked, [{ id: "supabase/replica_scale_readiness", by: ["pagerduty/workflow_finder"] }]);
  assert.ok(!result.evidence.some(row => row.id === "supabase/replica_scale_readiness"));
});

test("paired fixed-route MCP control keeps all three outcomes per task", async () => {
  const result = await compare();
  assert.equal(result.rows.length, 12);
  for (const template of new Set(result.rows.map(row => row.template))) {
    const group = result.rows.filter(row => row.template === template);
    assert.deepEqual(group.map(row => row.expected).sort(), ["inconclusive", "not_observed", "observed"]);
    for (const row of group) {
      for (const arm of ["diagnostics", "smart"]) {
        assert.equal(row[arm].outcome, row.expected, JSON.stringify(row));
        assert.equal(row[arm].promptTokens, null);
        assert.equal(row[arm].completionTokens, null);
        assert.ok(row[arm].evidenceBytes > 0 && row[arm].elapsedMs >= 0);
      }
    }
  }
  assert.equal(result.smart.mcpCalls, 12);
  assert.equal(result.diagnostics.mcpCalls, 45);
});

test("model mode reports only returned token usage and counts invalid answers as errors", async () => {
  const mock = (content, usage) => async (url, init) => {
    assert.equal(url, "http://127.0.0.1:11434/v1/chat/completions");
    assert.equal(init.redirect, "error");
    const body = JSON.parse(init.body);
    assert.equal(body.model, "local");
    assert.deepEqual(JSON.parse(body.messages[1].content), { question: "Q", criteria: "C", evidence: {} });
    return Response.json({ choices: [{ message: { content } }], usage });
  };
  const ask = request => classify("local", "Q", "C", {}, request);
  const reply = await ask(mock('{"outcome":"observed"}', { prompt_tokens: 10, completion_tokens: 2 }));
  assert.deepEqual(reply, { outcome: "observed", promptTokens: 10, completionTokens: 2 });
  assert.deepEqual(await ask(mock("maybe")), { outcome: "invalid", promptTokens: null, completionTokens: null });
});

test("local assistant chooses MCP calls and reports whole-task usage in both arms", async () => {
  const { tasks } = await import("./tasks/index.mjs");
  const { cases } = await import("../../../benchmarks/smart-queries/cases.mjs");
  const names = new Map([...tasks].map(([id, entry]) => [entry.name, id]));
  const calls = [];
  const request = async (url, init) => {
    const { tools, messages } = JSON.parse(init.body);
    const { question } = JSON.parse(messages[1].content);
    const replies = messages.filter(message => message.role === "tool").map(message => JSON.parse(message.content));
    const available = tools.map(tool => tool.function.name);
    calls.push(url);
    let message;
    if (!replies.length) {
      const selected = available.includes("smart_query_saved") ? ["smart_query_saved"] : available.reverse();
      message = { tool_calls: selected.map(name => ({ id: name, type: "function", function: { name, arguments: "{}" } })) };
    } else {
      const id = catalog.find(item => item.question === question).id;
      const outcome = replies[0].tool === "smart_query_saved" ? replies[0].findings.outcome :
        cases.find(task => task.template === id).control(
          Object.fromEntries(replies.map(reply => [names.get(reply.tool), reply.findings.answer])));
      message = { content: JSON.stringify({ outcome }) };
    }
    return Response.json({ choices: [{ message }], usage: { prompt_tokens: 40, completion_tokens: 5 } });
  };
  const result = await compare({ model: "local", agent: true, request });
  assert.equal(result.mode, "local-agent");
  assert.equal(calls.length, 48);
  assert.deepEqual([...new Set(calls)], ["http://127.0.0.1:11434/v1/chat/completions"]);
  for (const arm of ["diagnostics", "smart"]) {
    assert.equal(result[arm].accuracy, 1, JSON.stringify(result.rows[0]));
    assert.equal(result[arm].incomplete, 0);
    assert.equal(result[arm].modelTurns, 24);
    assert.equal(result[arm].promptTokens, 960);
    assert.equal(result[arm].completionTokens, 120);
  }
  assert.equal(result.diagnostics.mcpCalls, 45);
  assert.equal(result.smart.mcpCalls, 12);
  assert.ok(result.rows.every(row => row.smart.calls[0] === "smart_query_saved"));
});

test("agent rejects calls outside selection and never awards unsupported guesses", async () => {
  await assert.rejects(() => compare({ agent: true }), /requires --model/);
  const request = async (_, init) => {
    const smart = JSON.parse(init.body).tools.some(tool => tool.function.name === "smart_query_saved");
    const message = smart ? { content: '{"outcome":"observed"}' } :
      { tool_calls: [{ id: "x", type: "function", function: { name: "other", arguments: "{}" } }] };
    return Response.json({ choices: [{ message }] });
  };
  const result = await compare({ model: "local", agent: true, request });
  for (const arm of ["diagnostics", "smart"]) {
    assert.equal(result[arm].incomplete, 12);
    assert.equal(result[arm].correct, 0);
    assert.equal(result[arm].mcpCalls, 0);
    assert.equal(result[arm].promptTokens, null);
  }
  assert.ok(result.rows.every(row => row.smart.incomplete === "missing_evidence" && row.diagnostics.incomplete === "invalid_call"));
});
