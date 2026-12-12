import { expect, it } from "vitest";
import { qualifiedTools } from "../../src/qualified.js";
import { replay } from "./replay.js";
import { issuingPilot, runIssuing, stripeCases, stripePolicy } from "./stripe-rest.js";

it.each([
  ["byTransaction", "LINKED", 3], ["byDispute", "LINKED", 3], ["absent", "ABSENT", 3],
  ["twoPages", "LINKED", 4], ["partial", "UNKNOWN/partial", 4], ["unavailable", "UNKNOWN/unavailable", 3],
  ["noAuthorization", "UNKNOWN/incomplete", 2], ["wrongTransaction", "UNKNOWN/conflict", 1],
  ["backwards", "UNKNOWN/chronology", 3], ["liveRecord", "UNKNOWN/unavailable", 1],
] as const)("checks both SDK paths against the Issuing evidence for %s", async (key, answer, count) => {
  const [a, b] = await Promise.all([runIssuing(stripeCases[key], "composite"), runIssuing(stripeCases[key], "batch")]);
  for (const { result, reads, display } of [a, b]) {
    expect(reads).toBe(count);
    expect(display.answer).toBe(answer);
    expect(result.content).toEqual([{ type: "text", text: JSON.stringify(result.structuredContent) }]);
    expect(JSON.stringify(result)).not.toContain("private");
    if (key === "twoPages") expect(display).toMatchObject({ disputeIds: ["idp_D1", "idp_D2"] });
    if (key === "partial") expect(display).toMatchObject({ disputeIds: ["idp_D1"], reason: "timeout" });
  }
  expect(a.display).toEqual(b.display);
  expect(a.result.structuredContent?.evidence).toEqual(b.result.structuredContent?.evidence);
});

it("keeps both tools isolated, rejects other objects and prevents page limit overrides", async () => {
  const source = replay([]);
  for (const mode of ["batch", "composite"] as const) {
    const tool = issuingPilot(source, stripePolicy, mode);
    expect(qualifiedTools.some(t => t.descriptor.name === tool.descriptor.name)).toBe(false);
    for (const args of [{ id: "iauth_A1" }, { id: "ipi_T1", pageLimit: 4 }]) {
      expect((await tool.invoke(args, new AbortController().signal)).isError).toBe(true);
    }
  }
  expect(source.verify()).toBe(0);
});
