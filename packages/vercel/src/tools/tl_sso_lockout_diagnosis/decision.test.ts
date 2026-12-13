import { expect, it } from "vitest";
import { analyze, answer, input, source } from "./decision.js";

const query = { team: "team", user: "u1", at: 36000 };
const auth = { ...query, id: "a", outcome: "failure" };
const change = { ...query, id: "m", at: 36300, state: "confirmed" };
function run(rows: typeof change[], coverage = "complete", attempts = [auth]) {
  return answer.parse(analyze(query, source.parse({
    team: "team", from: 35000, through: 37000,
    attempts: { coverage: "complete", rows: attempts }, changes: { coverage, rows },
  })));
}
it("never projects later membership onto the attempt", () => {
  expect(run([change, change])).toMatchObject({ firstLaterConfirmation: 36300, membershipAtAttempt: "unknown",
    basis: "no_prior_record", timeline: [{ id: "m", at: 36300, state: "confirmed" }] });
  const prior = { ...change, id: "p", at: 36000, state: "absent" };
  expect(run([change, prior]).membershipAtAttempt).toBe("absent");
  expect(run([prior], "partial").basis).toBe("partial_history");
  expect(run([{ ...prior, team: "other" }]).timeline).toEqual([]);
  expect(run([prior], "complete", []).attempt).toBe("not_found");
});
it("preserves ambiguity and rejects direct identifiers", () => {
  const prior = { ...change, at: 35999 };
  expect(run([prior, { ...prior, state: "absent", id: "b" }]).basis).toBe("conflict");
  expect(run([prior, { ...prior, user: "other" }]).basis).toBe("conflict");
  expect(run([prior], "complete", [auth, { ...auth, id: "a2" }]).attempt).toBe("ambiguous");
  expect(input.safeParse({ ...query, user: "user@example.test" }).success).toBe(false);
});
