import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { z } from "zod";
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
