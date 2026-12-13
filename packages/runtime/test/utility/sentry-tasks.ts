// Synthetic only. The operator supplies a project, issue and sample size.
// Fetch the ordered event selection in every arm, including the grouped paths.
import { strict as assert } from "node:assert";
import { ToolSchema } from "@modelcontextprotocol/sdk/types.js";
import { z } from "zod";
import { cases, host } from "./acquisition/sentry.js";
import { targets } from "./acquisition/targets.js";
import { splitTool } from "./acquisition/split.js";
import { fixture, type Mode, type Trial } from "./model-tasks.js";
import { build } from "./operations/runner.js";
import { ReadFailure } from "./replay.js";
import { errorResult, type LocalTool } from "../../src/registry.js";

const target = targets.find(t => t.id === "sentry/issue_triage_and_forensics")!;
const modes: Mode[] = ["single", "batch", "composite"];
const selection = "fixture:ordered-sentry-events";
const scope = { issueId: host.issueId, projectId: host.projectId };
const schema = z.strictObject({ issueId: z.string(), sampleSize: z.int().min(1).max(3) });
const detail = z.strictObject({ position: z.int().min(1).max(3) });

function question(n: number) {
  return `Review Sentry issue 60 in project 50. Check the first ${n} selected events for Dec 1, 2026 UTC (end exclusive). Use only the selected sample. If the issue belongs to a different project, stop, use unavailable(scope_mismatch) as STATUS and replace the counts and gaps with details:unknown. Always keep the selected_events_only suffix.
Reply on one line: issue:STATUS matched:M/N exception_entries:E/K unknown:GAPS selected_events_only
N is the requested size. M counts matching issue and event IDs within the day. Among those, K counts known entries arrays including empty arrays, E counts arrays containing an exception. If K=0 write unknown instead of E/K. GAPS is none or comma-separated position=reason in order (1-based). Use entries_missing for null or missing entries, timeout for a timed-out detail, outside_window for excluded time. On wrong groupID or event ID, mark scope_mismatch and mark all later positions skipped. Continue after timeout. Do not invent observations.`;
}

// Six permutations give each arm two starts in each position.
export const sentryTrials = cases.flatMap(({ name, args, reads, expected }, i) => {
  const n = Number(args.sampleSize);
  const sample = { path: selection, query: scope, result: { ...scope, eventIds: host.eventIds.slice(0, n) } };
  const order = i < 3 ? modes : [...modes].reverse();
  return [...order.slice(i % 3), ...order.slice(0, i % 3)].map(mode => ({
    id: name, mode, expected, question: question(n), reads: [sample, ...reads],
  }));
});

function local(name: string, description: string, input: z.ZodObject,
  invoke: LocalTool["invoke"]): LocalTool {
  const { properties, required } = z.toJSONSchema(input, { io: "input" });
  return { id: "fixture/" + name, descriptor: ToolSchema.parse({ name, description,
    inputSchema: { type: "object", properties, required, additionalProperties: false },
    annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false } }), invoke };
}

export function sentryFixture(task: Trial) {
  const setup = fixture(task);
  const distractor = setup.tools.find(t => t.descriptor.name === "lookup_invoice")!;
  const { get } = setup.reader;
  const n = Number(cases.find(c => c.name === task.id)!.args.sampleSize);
  const path = "/api/0/organizations/" + host.organizationId + "/issues/" + host.issueId + "/";
  const text = (value: unknown) => ({ content: [{ type: "text" as const, text: JSON.stringify(value) }] });
  let selected: string[] = [];
  let stopped = false;
  const start = local(task.mode === "single" ? "read_issue_sample" : "review_issue_sample",
    task.mode === "single" ? "Get the issue and ordered event IDs. Then read details by position." :
      "Review the issue and the selected event details together. Return scoped findings.",
    schema, async (raw, signal) => {
      const q = schema.safeParse(raw);
      if (!q.success || q.data.issueId !== scope.issueId || q.data.sampleSize !== n) return errorResult("invalid_arguments");
      const sample = z.strictObject({ issueId: z.literal(scope.issueId), projectId: z.literal(scope.projectId),
        eventIds: z.array(z.string().regex(/^[a-f0-9]{32}$/)).length(n) }).parse(await get(selection, scope));
      if (task.mode === "single") {
        const issue = z.object({ id: z.string(), status: z.string(), project: z.object({ id: z.string() }) }).parse(await get(path));
        selected = issue.id === scope.issueId && issue.project.id === scope.projectId ? sample.eventIds : [];
        return text({ issue, eventIds: selected });
      }
      const scoped = { ...target, fixture: { ...target.fixture, host: { ...host, eventIds: sample.eventIds } } };
      const reader = {
        get: (path: string, query: Record<string, string | string[]> = {}) =>
          get(path, z.record(z.string(), z.string()).parse(query)),
        verify: () => setup.coverage().reads,
      };
      const tool = task.mode === "batch" ? build(scoped, reader, "batch") : splitTool(scoped, reader);
      const result = await tool.invoke({ sampleSize: n }, signal);
      assert(!result.isError && result.structuredContent);
      if (task.mode === "batch") return text(result.structuredContent.evidence);
      return result;
    });
  const event = local("read_event", "Read one selected event by 1-based position after read_issue_sample.",
    detail, async raw => {
      const pos = detail.safeParse(raw);
      const id = pos.success && selected[pos.data.position - 1];
      if (!id || stopped) return errorResult("invalid_arguments");
      try {
        const data = await get(path + "events/" + id + "/", { start: host.start, end: host.end, collapse: "adjacentEvents" });
        const row = z.object({ groupID: z.string(), eventID: z.string(), id: z.string().optional() }).parse(data);
        stopped = row.groupID !== scope.issueId || row.eventID !== id || (row.id !== undefined && row.id !== id);
        return text(data);
      } catch (err) {
        if (!(err instanceof ReadFailure)) throw err;
        return errorResult(err.reason);
      }
    });
  return { ...setup, tools: task.mode === "single" ? [start, event, distractor] : [start, distractor] };
}
