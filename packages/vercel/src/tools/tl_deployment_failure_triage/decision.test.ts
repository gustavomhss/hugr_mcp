import { expect, it } from "vitest";
import { analyze, answer, input, source } from "./decision.js";

const query = { project: "shop", start: 1, end: 60 };
const fail = { id: "a", revision: "R1", at: 10, target: "production", outcome: "failed" };
const pass = { ...fail, id: "d", at: 40, outcome: "succeeded" };
function review(attempts: typeof fail[], through = 60) {
  return answer.parse(analyze(query, source.parse({ project: "shop", from: 0, through, coverage: "complete", attempts })));
}
it("keeps failed attempts but resolves only same-target retries", () => {
  const rows = [pass, fail, { ...fail, id: "b", at: 20 }, { ...fail, id: "c", revision: "R2" },
    { ...pass, id: "e", revision: "R2", target: "preview" }];
  expect(review(rows)).toMatchObject({ observedFailures: 3, persistentProduction: ["R2"] });
  expect(review(rows)).toEqual(review([...rows.reverse(), fail]));
});
it("keeps stale, pending, simultaneous and conflicting results separate", () => {
  expect(review([fail], 59).groups[0]?.status).toBe("unknown");
  expect(review([fail, { ...pass, outcome: "pending" }]).groups[0]?.status).toBe("pending");
  expect(review([fail, { ...pass, at: 10 }]).groups[0]?.status).toBe("unknown");
  expect(review([fail, { ...pass, id: "a" }]).conflictingIds).toEqual(["a"]);
  expect(review([]).groups).toEqual([]);
  expect(input.safeParse({ ...query, end: 0 }).success).toBe(false);
});
