import { expect, it } from "vitest";
import { muse, museOptions, museSession } from "./muse.js";
import { evaluate } from "./model-run.js";
import { operatorCases } from "./operator-cases.js";
import { batchSession } from "./operator.js";
import { pairedFixture } from "./paired.js";

const call = { id: "call-1", type: "function", function: {
  name: "read_deployment_bundle", arguments: JSON.stringify({ deploymentId: "d1", alias: "shop.invalid" }),
} };
function reply(content: string | null, finish_reason = "stop", tool_calls: typeof call[] = []) {
  return { model: muse, provider: "Meta",
    choices: [{ finish_reason, message: { role: "assistant", content, tool_calls } }],
    usage: { prompt_tokens: 59, completion_tokens: 30, cost: 0, completion_tokens_details: { reasoning_tokens: 12 } } };
}

it.each([128, 2048, 8192])("keeps native calls and aggregate usage at a %i-token limit", async limit => {
  const task = operatorCases[0]!;
  const view = batchSession();
  const requests: object[] = [];
  const { chat, routes } = museSession(async payload => {
    requests.push(payload);
    return requests.length === 1 ? reply(null, "tool_calls", [call]) : reply("PASS/selected");
  }, limit);
  const row = await evaluate(task, chat, pairedFixture(task, "revised"), view.capture, view.modelText);
  expect(requests[0]).toMatchObject({ model: "meta/muse-ember-1.1:free", max_tokens: limit,
    provider: { max_price: { prompt: 0, completion: 0 } } });
  expect(requests[1]).toMatchObject({ messages: [expect.anything(), expect.anything(),
    { role: "assistant", tool_calls: [call] },
    { role: "tool", tool_call_id: "call-1", content: JSON.stringify(view.current()) }] });
  expect(routes).toEqual(Array(2).fill({ model: muse, provider: "Meta", cost: 0, reasoningTokens: 12 }));
  expect(row).toMatchObject({ solved: true, complete: true, total: 178, coverage: { reads: 3 } });
});

it("rejects changed models, costs and unsupported budgets", async () => {
  const r = reply("ok");
  for (const bad of [{ ...r, model: "meta/muse-ember" }, { ...r, usage: { ...r.usage, cost: 1 } }]) {
    const session = museSession(async () => bad, 128);
    await expect(session.chat({ messages: [], tools: [] })).rejects.toThrow("Invalid OpenRouter");
  }
  expect(() => museOptions(512)).toThrow("budget");
});

it("never runs a textual call or truncated arguments", async () => {
  for (const r of [reply(JSON.stringify(call)), reply(null, "length", [{ ...call,
    function: { ...call.function, arguments: "{" } }])]) {
    const task = operatorCases[0]!;
    const session = museSession(async () => r, 128);
    const row = await evaluate(task, session.chat, pairedFixture(task, "revised"));
    expect(row).toMatchObject({ solved: false, calls: [], coverage: { reads: 0 } });
  }
});
