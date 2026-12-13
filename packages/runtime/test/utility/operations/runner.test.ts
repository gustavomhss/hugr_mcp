import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { catalogSchema } from "../../../src/registry.js";
import { qualifiedTools } from "../../../src/qualified.js";
import { replay } from "../replay.js";
import { build, compare } from "./runner.js";
import { targets } from "./targets.js";

it("covers eight existing IDs and keeps both pilot variants outside the public registry", () => {
  const path = new URL("../../../../../catalog/inventory.json", import.meta.url);
  const catalog = catalogSchema.parse(JSON.parse(readFileSync(path, "utf8")));
  expect(targets).toHaveLength(8);
  expect(new Set(targets.map(t => t.id)).size).toBe(8);
  const names = new Set<string>();
  for (const target of targets) {
    expect(catalog.tools.find(t => t.id === target.id)).toMatchObject({
      status: "qualified", qualificationScope: "offline_snapshot",
    });
    expect(target.fixture.cases).toHaveLength(6);
    expect(new Set(target.fixture.cases.map(c => c.name)).size).toBe(6);
    expect(new Set(target.fixture.cases.map(c => c.expected)).size).toBeGreaterThan(1);
    for (const mode of ["composite", "batch"] as const) {
      const { descriptor } = build(target, replay([]), mode);
      expect(qualifiedTools.some(t => t.descriptor.name === descriptor.name)).toBe(false);
      expect(descriptor.annotations?.readOnlyHint).toBe(true);
      expect(descriptor.inputSchema.additionalProperties).toBe(false);
      names.add(descriptor.name);
    }
  }
  expect(names.size).toBe(16);
});

it.each(targets)("rejects extraneous input and invalid evidence for $id", async target => {
  const source = replay([]);
  const tool = build(target, source, "composite");
  const { args } = target.fixture.cases[0]!;
  const out = await tool.invoke({ ...args, injectedScope: "private-fixture" }, new AbortController().signal);
  expect(out.isError).toBe(true);
  expect(JSON.stringify(out)).not.toContain("private-fixture");
  expect(source.verify()).toBe(0);
  expect(target.adapter.review(target.fixture.host, args, { answer: "PASS" })).toBeNull();
});

it.each(targets)("binds real collector output to the host and request for $id", async target => {
  const { adapter, fixture } = target;
  const { args, reads, expected } = fixture.cases[0]!;
  const source = replay(reads);
  const evidence = await adapter.read(source, fixture.host, args, new AbortController().signal);
  expect(source.verify()).toBe(reads.length);
  expect(adapter.review(fixture.host, args, evidence)?.answer).toBe(expected);
  expect(adapter.review({}, args, evidence)).toBeNull();
  expect(adapter.review(fixture.host, { ...args, injectedScope: true }, evidence)).toBeNull();
  expect(adapter.review(fixture.host, args, { ...evidence, answer: "PASS" })).toBeNull();
});

it.each([0, 1, 2, 3, 4, 5])("checks eight independent SDK results and their batch controls, set %i", async index => {
  const { cases, peak, sessions } = await compare(index);
  expect(cases).toHaveLength(8);
  expect(peak).toBe(8);
  expect(sessions).toBe(2);
  for (const row of cases) {
    expect(row.readsPerArm).toBeGreaterThan(0);
    expect(row.display.answer.length).toBeGreaterThan(0);
  }
});
