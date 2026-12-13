import { expect, it } from "vitest";
import { evaluate } from "./model-run.js";
import { operatorCases } from "./operator-cases.js";
import { batchSession } from "./operator.js";
import { pairedFixture } from "./paired.js";
import { target } from "./check-cases.js";

const { deploymentId, alias } = target;
const name = "read_deployment_bundle";
const call = (args: object) => ({ function: { name, arguments: args } });
const reply = (content: string, ...tool_calls: ReturnType<typeof call>[]) => ({
  done: true, done_reason: "stop", prompt_eval_count: 25, eval_count: 4,
  message: { role: "assistant", content, tool_calls },
});

it.each(operatorCases)("changes only the model-facing tool result for $id", async task => {
  const prompts: unknown[] = [];
  const views: unknown[] = [];
  for (const summary of [false, true]) {
    const session = batchSession();
    const row = await evaluate({ ...task, expected: "unrelated" }, async ({ messages, tools }) => {
      if (messages.length === 2) {
        prompts.push(structuredClone({ messages, tools }));
        return reply("", call({ deploymentId, alias }));
      }
      const result = JSON.parse((messages[3] as { content: string }).content);
      if (summary) {
        expect(result).toEqual(session.current());
        expect(result.answer).toBe(task.expected);
      } else {
        expect(result).toMatchObject({ answer: null, evidence: { deployment: { state: "observed" } } });
      }
      return reply("wrong");
    }, pairedFixture(task, "revised"), session.capture, summary ? session.modelText : undefined);
    expect(session.projections()).toBe(Number(summary));
    expect(row).toMatchObject({ solved: false, answer: "wrong", total: 58, coverage: { reads: 3, distinct: 3 } });
    views.push(session.current());
  }
  expect(prompts[0]).toEqual(prompts[1]);
  expect(views[0]).toEqual(views[1]);
});

it("never supplies a prior summary to a distractor or an invalid call", async () => {
  const task = operatorCases[0]!;
  const session = batchSession();
  const script = [reply("", call({ deploymentId, alias })),
    reply("", { function: { name: "lookup_invoice", arguments: { invoiceId: "i" } } }),
    reply("", call({ deploymentId })), reply("wrong")];
  const row = await evaluate(task, async ({ messages }) => {
    const last = messages.at(-1) as { content: string };
    if (messages.length === 6) expect(JSON.parse(last.content)).toEqual({ status: "unavailable" });
    if (messages.length === 8) expect(JSON.parse(last.content).error).toBe("invalid_arguments");
    return script.shift();
  }, pairedFixture(task, "revised"), session.capture, session.modelText);
  expect(row.calls).toHaveLength(3);
  expect(session.projections()).toBe(1);
  expect(session.current()).toEqual({ status: "withheld", answer: null });
});
