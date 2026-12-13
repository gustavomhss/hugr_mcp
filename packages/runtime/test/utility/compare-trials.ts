// Offline receipt verification. Replay recorded function calls through MCP.
// The token counts are provider reports, not a local tokenizer estimate.
import { strict as assert } from "node:assert";
import { z } from "zod";
import { evaluate } from "./model-run.js";
import { muse, museOptions, route } from "./muse.js";
import type { Trial } from "./model-tasks.js";

const count = z.int().nonnegative();
const receipt = z.strictObject({
  id: z.string(), mode: z.enum(["single", "batch", "composite"]), expected: z.string(), answer: z.string(),
  stop: z.enum(["answer", "length", "content_filter", "call_limit"]), matches: z.boolean(),
  complete: z.boolean(), solved: z.boolean(), coverage: z.strictObject({ reads: count, distinct: count, required: count }),
  calls: z.array(z.strictObject({ name: z.string(), turn: count.positive(), error: z.string().nullable() })).max(5),
  inputs: z.array(z.strictObject({ name: z.string(), args: z.record(z.string(), z.unknown()) })).max(5),
  usage: z.array(z.strictObject({ input: count.positive(), output: count.max(2048), cached: count.nullable() })).min(1).max(6),
  routes: z.array(route.strict()), elapsedMs: count, input: count, output: count, total: count,
});
type Row = z.infer<typeof receipt>;

type Setup = (task: Trial) => NonNullable<Parameters<typeof evaluate>[2]>;

async function verify(row: Row, task: Trial, create: Setup) {
  const { routes, inputs, elapsedMs: _elapsedMs, ...expected } = row;
  assert.deepEqual([row.id, row.mode, row.expected], [task.id, task.mode, task.expected]);
  assert.equal(routes.length, row.usage.length);
  assert.equal(inputs.length, row.calls.length);
  const setup = create(task);
  let turn = 0;
  const replay = await evaluate(task, async () => {
    const usage = row.usage[turn]!;
    const via = routes[turn]!;
    assert.equal(via.provider, "Meta");
    assert((via.reasoningTokens ?? 0) <= usage.output);
    turn++;
    const calls = row.calls.flatMap((call, i) => {
      assert.equal(call.name, inputs[i]!.name);
      return call.turn === turn ? [{ function: { name: call.name, arguments: inputs[i]!.args } }] : [];
    });
    const last = turn === row.usage.length;
    const end = last && (row.stop === "length" || row.stop === "content_filter");
    return { done: true, done_reason: end ? row.stop : "stop", prompt_eval_count: usage.input,
      eval_count: usage.output, prompt_eval_cached_count: usage.cached ?? undefined,
      message: { role: "assistant", content: last ? row.answer : "", tool_calls: calls } };
  }, setup);
  assert.equal(turn, row.usage.length);
  assert.deepEqual(replay, expected);
}

function totals(rows: Row[]) {
  const sum = (measure: (row: Row) => number) => rows.reduce((a, r) => a + measure(r), 0);
  const cached = rows.flatMap(r => r.usage.map(u => u.cached));
  const reasoning = rows.flatMap(r => r.routes.map(v => v.reasoningTokens));
  const known = (items: (number | null)[]) => items.includes(null) ? null : items.reduce<number>((s, n) => s + n!, 0);
  return { attempts: rows.length, solved: sum(r => Number(r.solved)), complete: sum(r => Number(r.complete)),
    calls: sum(r => r.calls.length), reads: sum(r => r.coverage.reads), turns: sum(r => r.usage.length),
    input: sum(r => r.input), output: sum(r => r.output), total: sum(r => r.total),
    cached: known(cached), reasoning: known(reasoning) };
}

export async function compareTrials(lines: unknown[], experiment: string, tasks: Trial[], create: Setup) {
  const [header, ...results] = lines;
  const options = museOptions(2048);
  assert.deepEqual(header, { model: muse, transport: "openrouter", experiment, trials: tasks.length,
    options: { ...options, provider: { ...options.provider, only: ["meta"] } } });
  assert.equal(results.length, tasks.length);
  const rows = results.map(r => receipt.parse(r));
  for (const [index, row] of rows.entries()) await verify(row, tasks[index]!, create);
  const pick = (mode: Row["mode"]) => rows.filter(r => r.mode === mode);
  const composite = pick("composite");
  function paired(mode: "single" | "batch") {
    const pairs = pick(mode).map(a => ({ a, b: composite.find(b => b.id === a.id)! }));
    const shared = pairs.filter(({ a, b }) => a.solved && b.solved);
    return { shared: shared.length, wins: shared.filter(({ a, b }) => b.total < a.total).length,
      baselineTokens: shared.reduce((s, p) => s + p.a.total, 0), compositeTokens: shared.reduce((s, p) => s + p.b.total, 0) };
  }
  return { single: totals(pick("single")), batch: totals(pick("batch")), composite: totals(composite),
    sharedSuccesses: { single: paired("single"), batch: paired("batch") },
    misses: rows.filter(r => !r.solved).map(({ id, mode, answer, expected, stop, complete }) =>
      ({ id, mode, answer, expected, stop, complete })) };
}
