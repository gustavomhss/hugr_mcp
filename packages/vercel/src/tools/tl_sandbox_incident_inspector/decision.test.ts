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
