import { expect, it } from "vitest";
import { analyze, answer, input, source } from "./decision.js";
const q = input.parse({ team: "s", start: 540, end: 720, multiplier: 2 });
const members = Array.from("abcde", member => ({ member, shiftsComplete: true }));
const ordinary = Array.from("abcd", member => ({ member, shift: member, start: 510, end: 600 }));
const double = [{ member: "e", shift: "x", start: 540, end: 630 }, { member: "e", shift: "y", start: 600, end: 660 }];
function run(changes = {}) {
  const d = source.parse({ team: "s", start: 500, end: 720, rosterComplete: true, substitutionsComplete: true,
    members, shifts: [...ordinary, ...double], substitutions: [], ...changes });
  return answer.parse(analyze(q, d));
}
it("clips assignments and discards 30 duplicate minutes at the strict threshold", () => {
  expect(run().medianMinutes).toBe(60);
  expect(run().members[4]).toEqual({ member: "e", uniqueMinutes: 120, overlapMinutes: 30, above: false, sharePercent: 33.33 });
  expect(run({ shifts: [...double, ...ordinary, ...double] })).toEqual(run());
});
it("transfers only the replaced interval, combining identical overrides", () => {
  const sub = { member: "e", shift: "a", start: 540, end: 570 };
  const r = run({ shifts: [...ordinary, { member: "e", shift: "x", start: 600, end: 720 }], substitutions: [sub, sub] });
  expect(r.members[0]?.uniqueMinutes).toBe(30);
  expect(r.members[4]).toMatchObject({ uniqueMinutes: 150, above: true, overlapMinutes: 0 });
  expect(run({ substitutions: [sub, { ...sub, member: "b" }] }).status).toBe("conflict");
  expect(run({ substitutions: [{ ...sub, shift: "z" }] }).status).toBe("missing_shift");
});
it("keeps zeroes and gates on coverage", () => {
  expect(run({ shifts: [] }).status).toBe("zero_median");
  expect(run({ substitutionsComplete: false }).status).toBe("insufficient_coverage");
  const partial = [...members, { member: "f", shiftsComplete: false }];
  expect(run({ members: partial }).members[5]?.above).toBeNull();
  expect(run({ members: [...partial, { member: "g", shiftsComplete: false }] }).status).toBe("insufficient_coverage");
  expect(run({ shifts: [...ordinary, { ...ordinary[0]!, member: "b" }] }).status).toBe("conflict");
  expect(() => run({ members: [...members, ...members] })).toThrow();
  expect(() => input.parse({ ...q, end: 540 })).toThrow();
});
