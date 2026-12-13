import { expect, it } from "vitest";
import { parallelSession } from "./parallel-session.js";

it("admits four simultaneous SDK calls and isolates a simulated alias timeout", async () => {
  const session = await parallelSession();
  expect(session.peak).toBe(4);
  expect(session.reads).toBe(13);
  expect(session.answers.map(x => x.answer)).toEqual([
    "LINKED", "BLOCK/unavailable", "higher_crash_rate", "elevated_hour_after_change",
  ]);
});
