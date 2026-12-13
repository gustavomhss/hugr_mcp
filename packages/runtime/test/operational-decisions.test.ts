import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import * as recurrence from "@hugr/sentry/decision/release_regression_analysis";
import { bindDecisions, candidate, sourceSchemas } from "../src/candidates/operational-decisions.js";
import { errorResult } from "../src/registry.js";

function records() {
  return JSON.parse(readFileSync(new URL("../../../evidence/operational-decisions/sources.json", import.meta.url), "utf8"));
}
const signal = () => new AbortController().signal;

describe("host-selected local decisions", () => {
  it("rejects absent, duplicate, unknown and malformed sources before discovery", () => {
    const { sources } = records();
    for (const config of [
      { version: 2, sources }, { version: 1, sources: [] },
      { version: 1, sources: [sources[0], sources[0]] },
      { version: 1, sources: [{ id: "../extra", data: {} }] },
      { version: 1, sources: [sources[0], { ...sources[1], data: sources[0].data }] },
      { version: 1, sources: [{ ...sources[0], data: { ...sources[0].data, secret: true } }] },
    ]) expect(() => bindDecisions(config)).toThrow();
    expect(sourceSchemas().map(s => s.id)).toEqual(sources.map((s: { id: string }) => s.id));
  });

  it("isolates the selection, freezes a copy and answers distinct cutoffs without leaking other charges", async () => {
    const first = records().sources[0];
    first.data.charges.rows.push({ ...first.data.charges.rows[0], chargeId: "other_private_order" });
    const tools = bindDecisions({ version: 1, sources: [first] });
    expect([...tools.keys()]).toEqual(["stripe_refund_reconciliation"]);
    first.data.refunds.rows.length = 0;
    const tool = tools.get("stripe_refund_reconciliation")!;
    const args = { chargeId: "ch1", asOf: 100 };
    const original = await tool.invoke(args, signal());
    expect(original.structuredContent).toMatchObject({ findings: { answer: {
      confirmedMinor: 60, pendingMinor: 25, confirmedMinusApprovedMinor: -40, uncoveredMinor: 15,
    } } });
    expect(JSON.stringify(original)).not.toContain("other_private_order");
    const later = await tool.invoke({ ...args, asOf: 110 }, signal());
    expect(later.structuredContent).toMatchObject({ findings: { answer: {
      confirmedMinor: 85, pendingMinor: 0, confirmedMinusApprovedMinor: -15, uncoveredMinor: 15,
    } } });
    expect(await tool.invoke(args, signal())).toEqual(original);
    expect(await tool.invoke(args, AbortSignal.abort())).toEqual(errorResult("cancelled"));
  });

  it("rejects shape-valid output if it cannot be reproduced from the bound records", async () => {
    let calls = 0;
    const tool = candidate("fixture/check", "unstable_observation", {
      description: "fixture", input: z.strictObject({}), source: z.strictObject({}),
      answer: z.strictObject({ count: z.int() }), analyze: () => ({ count: ++calls }),
    }).bind({});
    expect(await tool.invoke({}, signal())).toEqual(errorResult("invalid_envelope"));
    expect(calls).toBe(2);
  });
});

it.each([false, true])("preserves all 112 conflicting issues through the adapter, reversed=%s", async reversed => {
  const query = { release: "v2", environment: "prod" };
  const data = {
    ...query, start: 100, end: 200,
    baseline: { coverage: "complete", rows: Array.from({ length: 16 }, (_, i) => [
      { issue: "B" + String(i).padStart(2, "0"), state: "open" },
      { issue: "B" + String(i).padStart(2, "0"), state: "resolved" },
    ]).flat() },
    occurrences: { coverage: "complete", rows: Array.from({ length: 48 }, (_, i) => ({
      id: "occurrence", issue: "O" + String(i).padStart(2, "0"), at: 110,
    })) },
    transitions: { coverage: "complete", rows: Array.from({ length: 48 }, (_, i) => ({
      id: "transition", issue: "T" + String(i).padStart(2, "0"), at: 120, action: "resolved",
    })) },
  };
  if (reversed) for (const collection of [data.baseline, data.occurrences, data.transitions]) collection.rows.reverse();
  const parsed = recurrence.source.parse(data);
  expect([parsed.baseline.rows.length, parsed.occurrences.rows.length, parsed.transitions.rows.length]).toEqual([32, 48, 48]);
  const expected = {
    state: "conflict", newIssues: [], resolvedInWindow: [], transient: [], recurring: [], reopened: [],
    continuing: [], insufficientHistory: [], netNewMinusResolved: null,
    conflictingIssues: [
      "B00", "B01", "B02", "B03", "B04", "B05", "B06", "B07",
      "B08", "B09", "B10", "B11", "B12", "B13", "B14", "B15",
      "O00", "O01", "O02", "O03", "O04", "O05", "O06", "O07",
      "O08", "O09", "O10", "O11", "O12", "O13", "O14", "O15",
      "O16", "O17", "O18", "O19", "O20", "O21", "O22", "O23",
      "O24", "O25", "O26", "O27", "O28", "O29", "O30", "O31",
      "O32", "O33", "O34", "O35", "O36", "O37", "O38", "O39",
      "O40", "O41", "O42", "O43", "O44", "O45", "O46", "O47",
      "T00", "T01", "T02", "T03", "T04", "T05", "T06", "T07",
      "T08", "T09", "T10", "T11", "T12", "T13", "T14", "T15",
      "T16", "T17", "T18", "T19", "T20", "T21", "T22", "T23",
      "T24", "T25", "T26", "T27", "T28", "T29", "T30", "T31",
      "T32", "T33", "T34", "T35", "T36", "T37", "T38", "T39",
      "T40", "T41", "T42", "T43", "T44", "T45", "T46", "T47",
    ],
  };
  expect(expected.conflictingIssues).toHaveLength(112);
  const report = recurrence.analyze(query, parsed);
  expect(report).toEqual(expected);
  const envelope = {
    protocol: "hugr/observation/1", tool: "sentry_issue_recurrence",
    findings: { query, sourceSha256: createHash("sha256").update(JSON.stringify(data)).digest("hex"), answer: expected },
  };
  const tools = bindDecisions({ version: 1, sources: [{ id: "sentry/release_regression_analysis", data }] });
  const result = await tools.get("sentry_issue_recurrence")!.invoke(query, signal());
  expect(result.isError).not.toBe(true);
  expect(result.structuredContent).toEqual(envelope);
  expect(result.content).toHaveLength(1);
  const text = result.content[0]!;
  expect(text.type).toBe("text");
  if (text.type !== "text") throw new Error("Expected complete JSON text");
  expect(JSON.parse(text.text)).toEqual(envelope);
  expect(Buffer.byteLength(text.text, "utf8")).toBeLessThanOrEqual(20_000);
  expect(recurrence.answer.parse(report)).toEqual(expected);
  expect(recurrence.answer.safeParse({ ...expected, conflictingIssues: [...expected.conflictingIssues, "Z00"] }).success).toBe(false);
});

// These additional cases use keyed observations. Reversing the records
// must not change which attempt, revision, interval or owner wins a join.
// Scalar arrays (including histogram bins) retain their intrinsic order.
function reverseRecords(value: unknown): unknown {
  if (Array.isArray(value)) {
    const rows = value.map(reverseRecords);
    if (rows.every(row => row !== null && typeof row === "object" && !Array.isArray(row))) rows.reverse();
    return rows;
  }
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.entries(value).map(([key, v]) => [key, reverseRecords(v)]));
  }
  return value;
}

it.each([
  ["sources", "cases"],
  ["alternate-sources", "counterexamples"],
])("keeps answers independent of record order in %s", async (sources, cases) => {
  function read(name: string) {
    return JSON.parse(readFileSync(new URL("../../../evidence/operational-decisions/" + name + ".json", import.meta.url), "utf8"));
  }
  const data: { id: string; data: unknown }[] = read(sources).sources;
  const examples: { id: string; name: string; query: unknown; expected: unknown }[] = read(cases);
  const selection = data.slice(-30).map(({ id, data }) => ({ id, data: reverseRecords(data) }));
  const tools = bindDecisions({ version: 1, sources: selection });
  expect(tools.size).toBe(30);
  for (const { name, id, query, expected } of examples.slice(-30)) {
    const tool = tools.get(name)!;
    expect(tool.id).toBe(id);
    const result = await tool.invoke(query, signal());
    expect(result.isError, name).not.toBe(true);
    expect(result.structuredContent?.findings, name).toEqual({ query, answer: expected, sourceSha256: expect.stringMatching(/^[0-9a-f]{64}$/) });
  }
});
