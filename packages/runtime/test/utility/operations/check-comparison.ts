import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { qualifiedTools } from "../../../src/qualified.js";
import { catalogSchema } from "../../../src/registry.js";
import { build, compare } from "./runner.js";
import type { Target } from "./targets.js";
import { ReadFailure, replay } from "../replay.js";

export function checkComparison(targets: Target[], previous: Target[], count: 8 | 29 = 8) {
  it("uses distinct qualified snapshots with six independent scripts each", () => {
    const path = new URL("../../../../../catalog/inventory.json", import.meta.url);
    const catalog = catalogSchema.parse(JSON.parse(readFileSync(path, "utf8")));
    expect(targets).toHaveLength(count);
    expect(new Set([...previous, ...targets].map(t => t.id)).size).toBe(previous.length + count);
    const names = new Set<string>();
    for (const target of targets) {
      expect(catalog.tools.find(t => t.id === target.id)).toMatchObject({
        status: "qualified", qualificationScope: "offline_snapshot",
      });
      const { cases } = target.fixture;
      expect(cases).toHaveLength(6);
      expect(new Set(cases.map(c => c.name)).size).toBe(6);
      expect(new Set(cases.map(c => c.expected)).size).toBeGreaterThan(1);
      expect(JSON.stringify(cases[0]!.reads)).toContain("private-fixture");
      for (const mode of ["composite", "batch"] as const) {
        const { descriptor } = build(target, replay([]), mode);
        expect(qualifiedTools.some(t => t.descriptor.name === descriptor.name)).toBe(false);
        expect(descriptor.annotations?.readOnlyHint).toBe(true);
        expect(descriptor.inputSchema.additionalProperties).toBe(false);
        names.add(descriptor.name);
      }
    }
    expect(names.size).toBe(2 * count);
  });

  it.each(targets)("keeps concise delivery host-only and preserves argument errors for $id", async target => {
    const { args } = target.fixture.cases[0]!;
    const source = replay([]);
    const json = build(target, source, "composite");
    const concise = build(target, source, "concise");
    expect(concise.descriptor).toStrictEqual(json.descriptor);
    const signal = new AbortController().signal;
    const invalid = { ...args, mode: "private-fixture" };
    const result = await concise.invoke(invalid, signal);
    expect(result.isError).toBe(true);
    expect(result).toStrictEqual(await json.invoke(invalid, signal));
    expect(JSON.stringify(result)).not.toContain("private-fixture");
    expect(source.verify()).toBe(0);
  });

  it.each(targets)("rechecks bindings and rejects supplied answers for $id", async target => {
    const { adapter, fixture } = target;
    const { args, reads, expected } = fixture.cases[0]!;
    const source = replay(reads);
    const data = await adapter.read(source, fixture.host, args, new AbortController().signal);
    expect(source.verify()).toBe(reads.length);
    expect(adapter.review(fixture.host, args, data)?.answer).toBe(expected);
    expect(adapter.review({}, args, data)).toBeNull();
    expect(adapter.review(fixture.host, { ...args, extra: true }, data)).toBeNull();
    expect(adapter.review(fixture.host, args, { ...data, answer: "PASS" })).toBeNull();
  });

  it.each([0, 1, 2, 3, 4, 5])("delivers the expected answer with identical evidence in set %i", async index => {
    const { cases, peak, sessions } = await compare(index, targets, true);
    expect(peak).toBe(count);
    expect(sessions).toBe(Math.ceil(count / 4));
    expect(cases).toHaveLength(count);
    for (const row of cases) {
      expect(row.readsPerArm).toBeGreaterThan(0);
      expect(row.display.answer.length).toBeGreaterThan(0);
      if (!("resultBytes" in row)) throw Error("Missing concise measurement");
      const { resultBytes, contentBytes } = row;
      // All bytes saved must come from the text fallback alone.
      expect(resultBytes.composite - resultBytes.concise).toBe(contentBytes.composite - contentBytes.concise);
    }
  });
}

// Check the text on its own. A short answer must not lose the qualification
// that distinguishes an observed subset from a total or an unknown from zero.
export function checkLimitations(targets: Target[], limitations: ReadonlyMap<string, RegExp>) {
  it.each(targets)("retains scope and explicit timeout in concise text for $id", async target => {
    const limitation = limitations.get(target.id);
    if (!limitation) throw Error("Missing scope qualification");
    let timeout = false;
    for (const scenario of target.fixture.cases) {
      const source = replay(scenario.reads);
      const tool = build(target, source, "concise");
      const result = await tool.invoke(scenario.args, new AbortController().signal);
      expect(source.verify()).toBe(scenario.reads.length);
      const [item] = result.content;
      if (result.isError || item?.type !== "text") throw Error(scenario.name);
      const { answer } = JSON.parse(item.text);
      expect(answer).toMatch(limitation);
      if (scenario.reads.some(r => r.result instanceof ReadFailure && r.result.reason === "timeout")) {
        expect(answer).toContain("timeout");
        timeout = true;
      }
    }
    expect(timeout).toBe(true);
  });
}
