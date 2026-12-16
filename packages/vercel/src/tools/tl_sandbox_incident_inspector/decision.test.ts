import { expect, it } from "vitest";
import { analyze, answer, input, source } from "./decision.js";

const query = { sandbox: "box", limitSeconds: 60 };
const state = { command: "job", attempt: "a", createdAt: 100, state: "running" };
const start = { command: "job", attempt: "a", startedAt: 670 };
function run(rows: typeof start[], coverage = "complete", commands = [state], sandbox = "box") {
  return answer.parse(analyze(query, source.parse({
    sandbox: "box", capturedAt: 700, commands: { coverage: "complete", rows: commands },
    starts: { sandbox, coverage, rows },
  })));
}
it("separates waiting and execution, including equality and missing starts", () => {
  expect(run([start, start]).attempts[0]).toMatchObject({ queueSeconds: 570, executionSeconds: 30, status: "within_limit" });
  expect(run([{ ...start, startedAt: 640 }]).aboveLimit).toEqual([]);
  expect(run([{ ...start, startedAt: 639 }]).aboveLimit).toEqual(["a"]);
  expect(run([]).attempts[0]).toMatchObject({ status: "missing_start", executionSeconds: null });
  expect(run([], "partial").attempts[0]?.status).toBe("start_unavailable");
  expect(run([], "complete", [{ ...state, state: "queued" }]).attempts[0]?.queueSeconds).toBe(600);
});
it("rejects cross-attribution, conflicting starts and impossible clocks", () => {
  expect(run([start], "complete", [state], "other").selection).toBe("wrong_sandbox");
  expect(run([{ ...start, attempt: "b" }]).unmatchedStarts).toEqual(["b"]);
  expect(run([{ ...start, command: "other" }]).attempts[0]?.status).toBe("conflict");
  expect(run([start, { ...start, startedAt: 640 }]).attempts[0]?.status).toBe("conflict");
  for (const startedAt of [99, 701]) expect(run([{ ...start, startedAt }]).attempts[0]?.status).toBe("invalid_time");
  expect(input.safeParse({ ...query, limitSeconds: 0 }).success).toBe(false);
});

it("bounds disputed and missing starts independently from measured queue effects and inclusive crossings", () => {
  const commands = ["a", "b", "c", "d", "e", "f", "g"].map(attempt => ({ ...state, attempt }));
  commands.push({ ...state, attempt: "h", createdAt: 640 });
  const rows = [["a", 640], ["b", 640], ["c", 639], ["d", 600], ["d", 639], ["e", 639], ["e", 640],
    ["f", 99], ["f", 600]].map(([attempt, startedAt]) => ({ ...start, attempt: String(attempt), startedAt: Number(startedAt) }));
  const first = run(rows, "partial", commands);
  expect(first.aboveLimit).toEqual(["c"]);
  expect(first.limitSensitivity).toEqual({
    runningConsidered: 7, ageAboveLimit: 6, queueExplains: 2, minimumAboveLimit: 2, maximumAboveLimit: 4,
    unresolved: [
      { row: 3, basis: "disputed_starts", minimumSeconds: 61, maximumSeconds: 100 },
      { row: 4, basis: "disputed_starts", minimumSeconds: 60, maximumSeconds: 61 },
      { row: 6, basis: "creation_to_capture", minimumSeconds: 0, maximumSeconds: 600 },
      { row: 7, basis: "creation_to_capture", minimumSeconds: 0, maximumSeconds: 60 },
    ],
    excludedConflictsOrClocks: [5], nextTimedExcessInSeconds: 1, nextTimedRows: [0, 1],
  });
  expect(run([...rows.reverse(), rows[0]!], "partial", commands.reverse())).toEqual(first);
});

it("excludes mismatched commands and inconsistent states, and never models a starts-only snapshot", () => {
  expect(run([{ ...start, command: "other" }]).limitSensitivity?.excludedConflictsOrClocks).toEqual([0]);
  expect(run([start], "complete", [state, { ...state, state: "queued" }]).limitSensitivity?.runningConsidered).toBe(0);
  expect(analyze({ sandbox: "box" }, { mode: "starts_only", sandbox: "box", capturedAt: 700,
    starts: [{ attempt: "a", startedAt: 200, exitRecorded: false }] }).limitSensitivity).toBeUndefined();
});

it("fits 32 unresolved attempts and 48 unmatched starts", () => {
  const commands = Array.from({ length: 32 }, (_, i) => ({ ...state, attempt: String(i).padStart(32, "a"), command: "c".repeat(32) }));
  const rows = Array.from({ length: 48 }, (_, i) => ({ ...start, attempt: String(i).padStart(32, "b") }));
  const result = run(rows, "complete", commands);
  expect(result.limitSensitivity?.maximumAboveLimit).toBe(32);
  expect(result.unmatchedStarts).toHaveLength(48);
  expect(Buffer.byteLength(JSON.stringify(result))).toBeLessThan(20_000);
});
