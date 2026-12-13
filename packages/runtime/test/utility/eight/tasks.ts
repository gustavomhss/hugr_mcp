// Paired comparison on already selected inputs. Give direct calls ordinal
// access to the same observations so they can all be requested in one turn.
import assert from "node:assert/strict";
import { z } from "zod";
import { ToolSchema } from "@modelcontextprotocol/sdk/types.js";
import { errorResult, type LocalTool } from "../../../src/registry.js";
import { targets as acquisition } from "../acquisition/targets.js";
import { targets as completion } from "../completion/targets.js";
import { splitTool } from "../acquisition/split.js";
import { fixture, type Mode, type Trial } from "../model-tasks.js";
import { build } from "../operations/runner.js";
import { replay } from "../replay.js";
import * as balance from "./balance.js";
import * as events from "./events.js";
import * as fields from "./fields.js";
import * as flags from "./flags.js";
import * as migrations from "./migrations.js";
import * as refunds from "./refunds.js";
import * as references from "./replay.js";
import * as webhooks from "./webhooks.js";

export const pilots = [balance, events, fields, flags, migrations, refunds, references, webhooks];
const orders: Mode[][] = [
  ["single", "batch", "composite"], ["batch", "composite", "single"], ["composite", "single", "batch"],
  ["composite", "batch", "single"], ["single", "composite", "batch"], ["batch", "single", "composite"],
];
export const trials = [0, 1].flatMap(index => pilots.flatMap((pilot, i) => {
  const { name, args, reads, expected } = pilot.cases[index]!;
  const id = pilot.id + "/" + name;
  const question = pilot.question + " Selection: " + JSON.stringify(args) +
    ". Check all " + reads.length + " preselected observations. Individual lookups may be requested together.";
  return orders[(i + index * 3) % orders.length]!.map(mode => ({ id, question, reads, expected, mode }));
}));

export function setup(task: Trial) {
  const pilot = pilots.find(p => task.id.startsWith(p.id + "/"))!;
  const scenario = pilot.cases.find(c => task.id === pilot.id + "/" + c.name)!;
  const target = [...acquisition, ...completion].find(t => t.id === pilot.id)!;
  const base = fixture(task);
  const single = task.mode === "single";
  const input = single ? z.strictObject({ position: z.int().min(1).max(task.reads.length) }) : z.strictObject({});
  const { properties, required } = z.toJSONSchema(input, { io: "input" });
  const name = single ? "read_observation" : "review_selection";
  const description = single ? "Read a selected observation by 1-based position. Request every position, in parallel if desired."
    : "Review all selected observations in a single call.";
  const observed = new Set<number>();
  let reads = 0;
  const tool: LocalTool = {
    id: "fixture/" + name,
    descriptor: ToolSchema.parse({ name, description,
      inputSchema: { type: "object", properties, required, additionalProperties: false },
      annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false } }),
    async invoke(raw, signal) {
      signal.throwIfAborted();
      const args = input.safeParse(raw);
      if (!args.success) return errorResult("invalid_arguments");
      if ("position" in args.data) {
        const i = args.data.position - 1;
        const value = task.reads[i]!.result;
        assert(!(value instanceof Error));
        reads++;
        observed.add(i);
        return { content: [{ type: "text", text: JSON.stringify(value) }] };
      }
      const source = replay(task.reads);
      const batch = task.mode === "batch";
      const adapter = batch ? build(target, source, "batch") : splitTool(target, source);
      const result = await adapter.invoke(scenario.args, signal);
      assert(!result.isError && result.structuredContent);
      reads += source.verify();
      task.reads.forEach((_, i) => observed.add(i));
      return batch ? { content: [{ type: "text", text: JSON.stringify(result.structuredContent.evidence) }] } : result;
    },
  };
  const invoice = base.tools.find(t => t.descriptor.name === "lookup_invoice")!;
  return { tools: [tool, invoice], reader: base.reader,
    coverage: () => ({ reads, distinct: observed.size, required: task.reads.length }) };
}
