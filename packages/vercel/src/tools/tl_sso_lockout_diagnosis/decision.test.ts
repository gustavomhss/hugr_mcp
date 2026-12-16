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

it("lets fresh evidence supersede an earlier disputed ID without erasing the conflict", () => {
  const disputed = [{ ...change, at: 35500 }, { ...change, at: 35700, state: "absent" }];
  const clear = { ...change, id: "clear", at: 35900 };
  expect(run([clear, ...disputed])).toMatchObject({
    conflictingChanges: ["m"], membershipAtAttempt: "confirmed", effectiveAt: 35900, basis: "effective_record",
    historyCoverage: { confirmedSeconds: 1000, unknownSeconds: 0, firstSupportedConfirmationInSeconds: 0 },
  });
  for (const at of [35600, 35700]) {
    expect(run([...disputed, { ...clear, at }])).toMatchObject({
      basis: "conflict", membershipAtAttempt: "unknown", historyCoverage: { unknownSeconds: 1000 },
    });
  }
  expect(run([...disputed, clear], "partial").membershipAtAttempt).toBe("unknown");
});

it("times uninterrupted evidence, including repeated confirmations, simultaneous conflicts and disputed IDs", () => {
  const rows = [
    { ...change, at: 36000, id: "initial" }, { ...change, at: 36020, id: "repeat" },
    { ...change, at: 36080, id: "x", state: "absent" }, { ...change, at: 36080, id: "y" },
    { ...change, at: 36100, id: "lost", state: "unconfirmed" },
    { ...change, at: 36200, id: "back" }, { ...change, at: 36300, id: "reused" },
    { ...change, at: 36350, id: "reused" }, { ...change, at: 36400, id: "later" },
    { ...change, at: 36500, id: "other", user: "other", state: "absent" },
  ];
  const history = run(rows).historyCoverage;
  expect(history).toEqual({ elapsedSeconds: 1000, confirmedSeconds: 780, unconfirmedSeconds: 100,
    absentSeconds: 0, unknownSeconds: 120, firstSupportedConfirmationInSeconds: 0,
    interruptedConfirmations: 2, endingConfirmedSeconds: 600 });
  expect(run([...rows.reverse(), rows[0]!]).historyCoverage).toEqual(history);
});

it("withholds duration on partial histories and distinguishes confirmation exactly at the endpoint", () => {
  expect(run([change], "partial")).toMatchObject({ firstLaterConfirmation: 36300,
    historyCoverage: { unknownSeconds: 1000, confirmedSeconds: 0, endingConfirmedSeconds: null,
      firstSupportedConfirmationInSeconds: null } });
  expect(run([{ ...change, at: 37000 }]).historyCoverage).toMatchObject({
    unknownSeconds: 1000, confirmedSeconds: 0, firstSupportedConfirmationInSeconds: 1000, endingConfirmedSeconds: 0 });
  expect(run([change], "complete", [auth, { ...auth, id: "second" }]).historyCoverage).toBeUndefined();
});

it("keeps 32 changes and 32 duplicate attempt observations bounded", () => {
  const rows = Array.from({ length: 32 }, (_, i) => ({ ...change, at: 36000 + i, id: String(i).padStart(32, "a"),
    state: i % 2 === 0 ? "confirmed" : "absent" }));
  const result = run(rows, "complete", Array(32).fill(auth));
  expect(result.historyCoverage).toMatchObject({ interruptedConfirmations: 16, confirmedSeconds: 16,
    absentSeconds: 984, endingConfirmedSeconds: null });
  expect(Buffer.byteLength(JSON.stringify(result))).toBeLessThan(20_000);
});
