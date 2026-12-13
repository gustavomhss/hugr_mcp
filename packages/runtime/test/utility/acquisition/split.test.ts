import { expect, it } from "vitest";
import { targets as completion } from "../completion/targets.js";
import { build } from "../operations/runner.js";
import { replay } from "../replay.js";
import { compareSplit, splitTool } from "./split.js";
import { targets as acquisition } from "./targets.js";

it.each([...acquisition, ...completion])("keeps split delivery local and preserves errors for $id", async target => {
  const source = replay([]);
  const split = splitTool(target, source);
  const original = build(target, source, "composite");
  expect(split.descriptor).toStrictEqual(original.descriptor);
  const args = { ...target.fixture.cases[0]!.args, mode: "private-fixture" };
  const signal = new AbortController().signal;
  const error = await split.invoke(args, signal);
  expect(error.isError).toBe(true);
  expect(error).toStrictEqual(await original.invoke(args, signal));
  expect(JSON.stringify(error)).not.toContain("private-fixture");
  expect(source.verify()).toBe(0);
});

const size = (cost: { requestBytes: number; resultBytes: number }) => cost.requestBytes + cost.resultBytes;

for (const [group, targets, expected] of [
  ["acquisition", acquisition, [48, 62, 59565, 61231, 52998]],
  ["completion", completion, [174, 198, 191659, 210295, 182219]],
] as const) {
  it("matches all answers, evidence and logical SDK costs for " + group, async () => {
    const totals = { direct: 0, concise: 0, split: 0 };
    let cases = 0, reads = 0;
    for (let index = 0; index < 6; index++) {
      const result = await compareSplit(index, targets);
      expect(result.peak).toBe(targets.length);
      expect(result.sessions).toBe(Math.ceil(targets.length / 4));
      for (const key of ["direct", "concise", "split"] as const) {
        expect(result.discovery[key]).toHaveLength(result.sessions);
        for (const list of result.discovery[key]) totals[key] += size(list);
        for (const row of result.cases) {
          expect(row.calls[key]).toHaveLength(key === "direct" ? row.reads : 1);
          for (const call of row.calls[key]) totals[key] += size(call);
        }
      }
      for (const row of result.cases) {
        cases++;
        reads += row.reads;
        expect(row.calls.split[0]!.resultBytes).toBeLessThan(row.calls.concise[0]!.resultBytes);
      }
    }
    expect([cases, reads, totals.direct, totals.concise, totals.split]).toEqual(expected);
  });
}
