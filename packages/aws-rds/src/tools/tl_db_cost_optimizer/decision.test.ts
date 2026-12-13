import { expect, it } from "vitest";
import { analyze, answer, input, source } from "./decision.js";

const q = { start: 100, end: 200 };
const line = { id: "C", members: ["A", "B"], minor: 90000 };
const d = source.parse({ ...q, account: "acct", currency: "USD", inventory: "complete", billing: "complete",
  usage: "complete", instances: [{ id: "A", storage: "gp2", family: "m5" }, { id: "B", storage: "gp3", family: "r4" }],
  charges: [line, { ...line, members: ["B","A"] }], cpu: [{id: "A", meanBps: 0}] });
const check = (patch: Partial<typeof d> = {}) => answer.parse(analyze(q, { ...d, ...patch }));
it("counts a shared line once and ranks only comparable direct charges", () => {
  expect(check().sharedMinor).toBe(90000);
  expect(check().instances.map(i => i.rank)).toEqual([null,null]);
  const charges = [{ ...line, members: ["A"], minor: 0 }, { ...line, members: ["B"], id: "D" }];
  expect(check({ charges }).instances.map(i => i.rank)).toEqual([2,1]);
  expect(check({ charges }).instances[0]?.meanCpuBps).toBe(0);
  expect(check({ charges, billing: "partial" }).instances.every(i => i.rank === null)).toBe(true);
});
it("isolates conflicts, missing attribution, and mismatched periods", () => {
  expect(check({ charges: [line, { ...line, minor: 1 }] })).toMatchObject({ conflictIds: ["C"], sharedMinor: null });
  expect(check({ charges: [{ ...line, members: [] }] }).unattributedMinor).toBe(90000);
  expect(check({ end: 201 }).periodMatches).toBe(false);
  expect(input.safeParse({ start: 100, end: 100 }).success).toBe(false);
  expect(source.safeParse({ ...d, charges: [{ ...line, members: ["A","A"] }] }).success).toBe(false);
});
