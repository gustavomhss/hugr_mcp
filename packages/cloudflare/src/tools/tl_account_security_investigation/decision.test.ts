import { expect, it } from "vitest";
import { analyze, answer, input, source } from "./decision.js";

const q = { account: "acct", start: 8, end: 12 };
const link = { id: "L", kind: "token" as const, actor: "T", start: 8, end: 10 };
const d = source.parse({ account: "acct",
  audit: { coverage: "complete", start: 8, end: 12, events: [9,10,11].map(at => ({
    at, actor: "T", kind: "token", id: "E" + (at - 8) })) },
  history: { coverage: "complete", start: 8, end: 12, links: [link, link, { ...link, id: "M", kind: "member", end: null }] },
});
const states = (data = d) => answer.parse(analyze(q, data)).events.map(e => e.state);
it("distinguishes events before, at and after removal and separates actor kinds", () => {
  expect(states()).toEqual(["supported", "gap", "gap"]);
  expect(states({ ...d, history: { ...d.history, end: 11 } })).toEqual(["supported", "gap", "incomplete"]);
  expect(states({ ...d, history: { ...d.history, coverage: "partial" } })).toEqual(Array(3).fill("incomplete"));
  expect(analyze({ ...q, account: "Other" }, d).events).toEqual([]);
});
it("retains overlapping and conflicting evidence", () => {
  expect(states({ ...d, history: { ...d.history, links: [link, { ...link, id: "X" }] } })[0]).toBe("ambiguous");
  const first = d.audit.events[0]!;
  expect(states({ ...d, audit: { ...d.audit, events: [first, { ...first, at: 11 }] } })).toEqual(["event_conflict"]);
  expect(input.safeParse({ ...q, end: 8 }).success).toBe(false);
  expect(source.safeParse({ ...d, history: { ...d.history, links: [{ ...link, end: 7 }] } }).success).toBe(false);
});
