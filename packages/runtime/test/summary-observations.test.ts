import { expect, it } from "vitest";
import { compactResultText } from "../src/result-text.js";
import { qualifiedTools } from "../src/qualified.js";

const name = "sentry_release_issue_delta_snapshot";
const tool = qualifiedTools.find(t => t.descriptor.name === name)!;
const scope = { scopeAlias: "no_scope_alias_in_summary", selectionState: "complete",
  windowStart: 100, windowEnd: 200, basis: "supplied_comparable_distinct_issue_observation_counts" };
const row = { alias: "no_row_alias_in_summary", state: "complete", newIssues: 1, resolvedIssues: 0 };
const invoke = (rows: unknown[], selectionState = "complete") =>
  tool.invoke({ ...scope, selectionState, rows }, new AbortController().signal);

it.each([
  [1, 0, 100, 1], [10000, 0, 100, 10000], [10000, 10000, 0, 0], [0, 0, 0, 0], [2, 7, 0, -5],
] as const)("preserves the magnitude of %i new and %i resolved issues", async (newIssues, resolvedIssues, score, netDelta) => {
  const full = await invoke([{ ...row, newIssues, resolvedIssues }]);
  expect(compactResultText(full, "json")).toBe(full);
  const summary = compactResultText(full, "summary");
  expect(summary.structuredContent).toBe(full.structuredContent);
  const item = summary.content[0];
  if (item?.type !== "text") throw Error("missing summary");
  expect(JSON.parse(item.text)).toMatchObject({ tool: name, score, limitation: expect.stringContaining("overlap"),
    observations: { counts: { selected: 1, comparable: 1 }, totals: { newIssues, resolvedIssues, netDelta } } });
  expect(item.text).not.toContain("alias_in_summary");
  expect(Buffer.byteLength(JSON.stringify(summary))).toBeLessThan(Buffer.byteLength(JSON.stringify(full)));
});

it("shows both directions when changes cancel and excludes incomplete rows from totals", async () => {
  const full = await invoke([row, { ...row, alias: "second", newIssues: 0, resolvedIssues: 1 },
    { ...row, alias: "third", state: "partial", newIssues: 200 }], "partial");
  const item = compactResultText(full, "summary").content[0];
  if (item?.type !== "text") throw Error("missing summary");
  expect(JSON.parse(item.text).observations).toEqual({
    selectionState: "partial",
    counts: { selected: 3, comparable: 2, positive: 1, negative: 1, incomplete: 1, balanced: 0 },
    totals: { newIssues: 1, resolvedIssues: 1, netDelta: 0, positiveDelta: 1, negativeMagnitude: 1 },
  });
});

it("leaves unscored evidence, multipart text and unknown shapes intact", async () => {
  const error = await invoke([{ ...row, state: "unavailable", newIssues: null, resolvedIssues: null }]);
  expect(error.isError).toBe(true);
  expect(compactResultText(error, "summary")).toBe(error);
  const full = await invoke([row]);
  const multi = { ...full, content: [...full.content, ...full.content] };
  expect(compactResultText(multi, "summary")).toBe(multi);
  const structuredContent = { ...full.structuredContent, findings: {} };
  const drift = { structuredContent, content: [{ type: "text" as const, text: JSON.stringify(structuredContent) }] };
  expect(compactResultText(drift, "summary")).toBe(drift);
});
