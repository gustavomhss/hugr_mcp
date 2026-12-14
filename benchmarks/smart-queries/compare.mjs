import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import { createLocalServer } from "../../packages/runtime/src/server.ts";
import { fixedCompositionRegistry } from "../../packages/runtime/providers/composition/index.mjs";
import { deepCatalog } from "../../packages/runtime/providers/composition/deep.mjs";
import { tasks } from "../../packages/runtime/providers/tasks/index.mjs";
import { holdout } from "./holdout.mjs";
import { cases } from "./cases.mjs";
import { fixtureRegistry } from "./fixtures.mjs";

// Use the same pinned SDK as the runtime. The benchmark is not a package.
const require = createRequire(new URL("../../packages/runtime/package.json", import.meta.url));
const { Client } = require("@modelcontextprotocol/sdk/client/index.js");
const { InMemoryTransport } = require("@modelcontextprotocol/sdk/inMemory.js");
const labels = ["observed", "not_observed", "inconclusive"];

const instructions = 'Reply only with {"outcome":"observed"}, {"outcome":"not_observed"} or {"outcome":"inconclusive"}. All conditions must hold. Use inconclusive for missing evidence, failed coverage or mismatched scope. A saved query reports the evaluation directly.';
async function modelTurn(model, messages, request, tools) {
  const response = await request("http://127.0.0.1:11434/v1/chat/completions", {
    method: "POST", redirect: "error", signal: AbortSignal.timeout(120_000),
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ model, temperature: 0, max_tokens: tools ? 512 : 64, messages, tools }),
  });
  if (!response.ok) throw Error("Local model returned HTTP " + response.status);
  const { choices, usage } = await response.json();
  const tokens = n => Number.isSafeInteger(n) && n >= 0 ? n : null;
  return {
    message: choices?.[0]?.message,
    promptTokens: tokens(usage?.prompt_tokens), completionTokens: tokens(usage?.completion_tokens),
  };
}

function decision(message) {
  try {
    const answer = JSON.parse(message?.content);
    if (labels.includes(answer?.outcome) && Object.keys(answer).length === 1) return answer.outcome;
  } catch {
    // Invalid replies are incorrect, including on inconclusive cases.
  }
  return "invalid";
}

export async function classify(model, question, criteria, evidence, request = fetch) {
  const { message, ...usage } = await modelTurn(model, [
    { role: "system", content: instructions },
    { role: "user", content: JSON.stringify({ question, criteria, evidence }) },
  ], request);
  return { outcome: decision(message), ...usage };
}

async function runAgent({ client, model, request, question, criteria, evidence }) {
  const { tools } = await client.listTools();
  const allowed = new Set(tools.map(tool => tool.name));
  const functions = tools.map(({ name, description }) => ({
    type: "function", function: { name, description, parameters: { type: "object", properties: {}, additionalProperties: false } },
  }));
  const messages = [
    { role: "system", content: "Collect all required evidence using the available tools. Call each at most once with {}. Choose the tools that cover the question. For your final answer follow these rules. " + instructions },
    { role: "user", content: JSON.stringify({ question, criteria }) },
  ];
  const ids = new Set();
  const stats = { modelTurns: 0, promptTokens: 0, completionTokens: 0, calls: [] };
  const incomplete = reason => ({ ...stats, outcome: "invalid", incomplete: reason });
  for (let round = 0; round < 6; round++) {
    let reply;
    stats.modelTurns++;
    try {
      reply = await modelTurn(model, messages, request, functions);
    } catch {
      stats.promptTokens = stats.completionTokens = null;
      return incomplete("model_request_failed");
    }
    for (const key of ["promptTokens", "completionTokens"]) {
      stats[key] = stats[key] === null || reply[key] === null ? null : stats[key] + reply[key];
    }
    const calls = reply.message?.tool_calls ?? [];
    if (!Array.isArray(calls) || calls.length > tools.length) return incomplete("invalid_calls");
    if (!calls.length) {
      if (!evidence.smart_query_saved && [...allowed].some(name =>
        name !== "smart_query_saved" && !Object.hasOwn(evidence, name))) return incomplete("missing_evidence");
      const outcome = decision(reply.message);
      return outcome === "invalid" ? incomplete("invalid_answer") : { ...stats, outcome };
    }
    messages.push({ role: "assistant", content: null, tool_calls: calls });
    for (const call of calls) {
      const name = call?.function?.name;
      if (call?.type !== "function" || typeof call.id !== "string" || !call.id || ids.has(call.id) ||
          !allowed.has(name) || Object.hasOwn(evidence, name) ||
          typeof call.function.arguments !== "string" || !/^\s*\{\s*\}\s*$/.test(call.function.arguments)) {
        return incomplete("invalid_call");
      }
      ids.add(call.id);
      stats.calls.push(name);
      const result = await client.callTool({ name, arguments: {} });
      if (result.isError || !result.structuredContent) return incomplete("tool_failed");
      evidence[name] = result.structuredContent;
      messages.push({ role: "tool", tool_call_id: call.id, content: JSON.stringify(evidence[name]) });
    }
  }
  return incomplete("turn_limit");
}

async function evaluate({ item, task, registry, arm, model, agent, request }) {
  const saved = arm === "smart";
  let available = registry;
  if (saved) {
    const fixed = fixedCompositionRegistry(registry, task.plan ? { plan: item.plan } : { template: item.id });
    available = agent ? new Map([...registry, ...fixed]) : fixed;
  }
  const server = createLocalServer(available);
  const client = new Client({ name: "paired-evaluation", version: "1" });
  const [left, right] = InMemoryTransport.createLinkedPair();
  try {
    await server.connect(right);
    await client.connect(left);
    const started = performance.now();
    const evidence = {};
    if (agent) {
      const reply = await runAgent({ client, model, request, question: item.question, criteria: task.criteria, evidence });
      return {
        ...reply, elapsedMs: performance.now() - started, mcpCalls: reply.calls.length,
        evidenceBytes: Buffer.byteLength(JSON.stringify(evidence)),
      };
    }
    for (const { id } of saved ? [{ id: "smart_query_saved" }] : item.plan.steps) {
      const name = saved ? id : tasks.get(id).name;
      const result = await client.callTool({ name, arguments: {} });
      if (result.isError || !result.structuredContent) throw Error("MCP call failed for " + name);
      evidence[id] = result.structuredContent;
    }
    const reply = model ? await classify(model, item.question, task.criteria, evidence, request) : {
      outcome: saved ? evidence.smart_query_saved.findings.outcome :
        task.control(Object.fromEntries(Object.entries(evidence).map(([id, data]) => [id, data.findings.answer]))),
      promptTokens: null, completionTokens: null,
    };
    return {
      ...reply, elapsedMs: performance.now() - started, mcpCalls: Object.keys(evidence).length,
      evidenceBytes: Buffer.byteLength(JSON.stringify(evidence)),
    };
  } finally {
    await client.close();
    await server.close();
  }
}

function summarize(rows, arm) {
  const values = rows.map(row => row[arm]);
  const sum = key => values.some(v => v[key] === null) ? null : values.reduce((total, v) => total + v[key], 0);
  const correct = rows.filter(row => row[arm].outcome === row.expected).length;
  return {
    falseCertainty: rows.filter(r => r.expected === "inconclusive" && ["observed","not_observed"].includes(r[arm].outcome)).length,
    correct, total: rows.length, accuracy: correct / rows.length,
    incomplete: values.filter(v => v.incomplete).length,
    ...(values[0].modelTurns ? { modelTurns: sum("modelTurns") } : {}),
    mcpCalls: sum("mcpCalls"), evidenceBytes: sum("evidenceBytes"),
    promptTokens: sum("promptTokens"), completionTokens: sum("completionTokens"), elapsedMs: sum("elapsedMs"),
  };
}

export async function compare({ model, agent = false, request = fetch, unseen = false, onPair } = {}) {
  if (agent && !model?.trim()) throw Error("--agent requires --model NAME");
  const catalog = deepCatalog();
  const rows = [];
  for (const task of unseen ? holdout : cases) {
    const item = task.plan ? { ...task, id: task.template } : catalog.find(entry => entry.id === task.template);
    for (const [scenario, expected, edit] of [["standard", "observed", task.standard], ...task.variants]) {
      const registry = await fixtureRegistry(item, edit);
      const order = rows.length % 2 ? ["smart", "diagnostics"] : ["diagnostics", "smart"];
      const row = { template: item.id, scenario, expected, order };
      for (const arm of order) row[arm] = await evaluate({ item, task, registry, arm, model, agent, request });
      rows.push(row);
      onPair?.(row);
    }
  }
  return {
    suite: unseen ? "holdout" : "standard",
    mode: agent ? "local-agent" : model ? "local-model" : "deterministic-control", model: model ?? null,
    diagnostics: summarize(rows, "diagnostics"), smart: summarize(rows, "smart"), rows,
  };
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const { values } = parseArgs({ options: { model: { type: "string" }, agent: { type: "boolean" }, unseen: { type: "boolean" } } });
  if (values.model !== undefined && !values.model.trim()) throw Error("Provide a local model name");
  const result = await compare(values);
  console.log(JSON.stringify(result, null, 2));
  if (result.smart.incomplete || result.diagnostics.incomplete) process.exitCode = 1;
  if (!values.model && (result.smart.accuracy !== 1 || result.diagnostics.accuracy !== 1)) process.exitCode = 1;
}
