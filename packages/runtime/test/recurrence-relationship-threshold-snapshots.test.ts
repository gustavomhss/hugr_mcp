import { describe, it, expect } from "vitest";
import { fileURLToPath } from "node:url";
import {
  withSnapshotClient,
  callSnapshot,
  productionEntry,
  verifySnapshotTextParity,
} from "./offline-snapshot-harness.js";
import { scoredCases, unscoredCases, legacyNames } from "./recurrence-relationship-threshold-cases.mjs";

const fixture = fileURLToPath(new URL("./recurrence-relationship-threshold-fixture-server.ts", import.meta.url));
const bytes = (value: unknown) => Buffer.byteLength(JSON.stringify(value), "utf8");

describe("offline log recurrence, interface relationships and bucket finding thresholds", () => {
  it("preserves scored findings through official-client discovery and both stdio text modes", async () => {
    await verifySnapshotTextParity(fixture, scoredCases, "HUGR_RECURRENCE_RELATIONSHIP_THRESHOLD_STDIO");
    await withSnapshotClient(fixture, ["json"], async client => {
      await client.listTools();
      for (const testCase of scoredCases) {
        const result = await callSnapshot(client, testCase.name, testCase.args);
        expect(result.structuredContent?.findings).toEqual(testCase.expected.findings);
        expect(bytes(result.structuredContent)).toBeLessThanOrEqual(20_000);
      }
    });
  });

  it("retains complete unscored evidence and the compatible first error block in both modes", async () => {
    const run = (mode: "json" | "summary") => withSnapshotClient(fixture, [mode], async client => {
      await client.listTools();
      const results = [];
      for (const testCase of unscoredCases) {
        const result = await callSnapshot(client, testCase.name, testCase.args);
        const expected = {
          protocol: "hugr/unscored/1",
          tool: testCase.name,
          error: "insufficient_evidence",
          findings: testCase.expectedFindings,
        };
        expect(result.isError).toBe(true);
        expect(result.structuredContent).toEqual(expected);
        expect(result.structuredContent).not.toHaveProperty("decision");
        expect(result.content).toHaveLength(2);
        expect(result.content[0]).toEqual({ type: "text", text: '{"error":"insufficient_evidence"}' });
        const detail = result.content[1];
        if (detail?.type !== "text") throw new Error("missing unscored JSON evidence");
        expect(JSON.parse(detail.text)).toEqual(expected);
        expect(bytes(result.structuredContent)).toBeLessThanOrEqual(20_000);
        results.push(result);
      }
      return results;
    });
    const full = await run("json");
    expect(await run("summary")).toEqual(full);
    for (const [index, testCase] of unscoredCases.entries()) {
      console.info("HUGR_RECURRENCE_RELATIONSHIP_THRESHOLD_UNSCORED " + JSON.stringify({
        tool: testCase.name,
        structuredBytes: bytes(full[index]!.structuredContent),
        findingsParity: true,
        textModes: 2,
      }));
    }
  });

  it("rejects unsupported details without echoing input or retaining invalid evidence", async () => {
    await withSnapshotClient(fixture, ["summary"], async client => {
      await client.listTools();
      for (const testCase of scoredCases) {
        const result = await callSnapshot(client, testCase.name, {
          ...testCase.args,
          rawProviderField: "synthetic-unsupported-detail",
        });
        expect(result).toMatchObject({
          isError: true,
          content: [{ type: "text", text: '{"error":"invalid_arguments"}' }],
        });
        expect(result.structuredContent).toBeUndefined();
        expect(JSON.stringify(result)).not.toContain("synthetic-unsupported-detail");
      }
    });
  });

  it("invokes registered snapshots and rejects preserved legacy names through the production CLI", async () => {
    await withSnapshotClient(productionEntry, [], async client => {
      const names = (await client.listTools()).tools.map(tool => tool.name);
      for (const testCase of scoredCases) {
        expect(names).toContain(testCase.name);
        const result = await callSnapshot(client, testCase.name, testCase.args);
        expect(result.isError).not.toBe(true);
        expect(result.structuredContent).toMatchObject({ tool: testCase.name, ...testCase.expected });
        expect(result.structuredContent?.findings).toEqual(testCase.expected.findings);
      }
      for (const name of legacyNames) {
        expect(names).not.toContain(name);
        expect(await callSnapshot(client, name, {})).toMatchObject({
          isError: true,
          content: [{ type: "text", text: '{"error":"unknown_tool"}' }],
        });
      }
    });
  });
});
