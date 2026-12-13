import { expect, it } from "vitest";
import { analyze, answer, input, source } from "./decision.js";

const q = { asOf: 11 };
const event = { item: "Key", cycle: "B", completedAt: 11, id: "E" };
const d = source.parse({ account: "acct", calendar: "complete",
  cycles: [{ item: "Key", cycle: "A", startsAt: 0, dueAt: 10 },
    { item: "Key", cycle: "B", startsAt: 10, dueAt: 12 }],
  history: { from: 0, through: 11, coverage: "complete", records: [event, event] } });
const check = (patch: Partial<typeof d.history> = {}) =>
  answer.parse(analyze(q, { ...d, history: { ...d.history, ...patch } })).cycles.map(c => c.state);
it("matches by item and cycle under complete and partial histories", () => {
  expect(check()).toEqual(["overdue_missing", "on_time"]);
  expect(check({ from: 1 })).toEqual(["insufficient", "on_time"]);
  expect(check({ coverage: "partial" })).toEqual(["insufficient", "insufficient"]);
  expect(check({ records: [{ ...event, item: "Other", cycle: "A" }] })).toEqual(["overdue_missing", "open"]);
});
it("resolves deadline boundaries and contradictory IDs", () => {
  const a = { ...event, cycle: "A" };
  expect(check({ records: [a] })[0]).toBe("late");
  expect(check({ records: [{ ...a, completedAt: 10 }] })[0]).toBe("on_time");
  expect(check({ records: [a, event] })).toEqual(["conflict", "conflict"]);
  expect(analyze({ asOf: 10 }, d).cycles[0]?.state).toBe("open");
  expect(input.safeParse({ asOf: -1 }).success).toBe(false);
  expect(source.safeParse({ ...d, history: { ...d.history, through: 9 } }).success).toBe(false);
});
