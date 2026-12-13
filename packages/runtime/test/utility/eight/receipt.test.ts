import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { expect, it, vi } from "vitest";
import { compareTrials } from "../compare-trials.js";
import { setup, trials } from "./tasks.js";

// Original PR #60 receipt. Do not regenerate it with a new model session or
// normalize its answers: the recorded failures are part of the evidence.
const receiptPath = new URL("../../../../../evidence/agent-utility/models/eight.jsonl", import.meta.url);
const raw = readFileSync(receiptPath);
const sha256 = "cee17e91b575c3d1f697cc102fd60a4626ffaa35a49affa081672f9c6df62d65";
const lines: unknown[] = raw.toString("utf8").trimEnd().split("\n").map(line => JSON.parse(line));

it("retains the exact original header and 48 trials, including the final newline", () => {
  expect(raw.length).toBe(45_829);
  expect(createHash("sha256").update(raw).digest("hex")).toBe(sha256);
  expect(raw.at(-1)).toBe(10);
  expect(raw.toString("utf8").split("\n")).toHaveLength(50);
  expect(lines).toHaveLength(49);
  expect(lines[0]).toEqual({
    model: "meta/muse-ember-1.1:free", transport: "openrouter", experiment: "eight", trials: 48,
    options: { temperature: 0, seed: 42, max_tokens: 2048, stream: false, reasoning: { effort: "low" },
      provider: { max_price: { prompt: 0, completion: 0 }, only: ["meta"] } },
  });
});

it("replays all recorded trials over in-memory MCP and preserves the nine failed answers", async () => {
  const fetch = vi.spyOn(globalThis, "fetch").mockRejectedValue(Error("receipt replay must remain offline"));
  try {
    const report = await compareTrials(lines, "eight", trials, setup);
    // Literal totals of the frozen rows, independently summed without calling
    // compareTrials. All modes retain failures and their full charged usage.
    expect(report.single).toEqual({ attempts: 16, solved: 13, complete: 16, calls: 36, reads: 36, turns: 32,
      input: 34_136, output: 12_377, total: 46_513, cached: 14_220, reasoning: 9_386 });
    expect(report.batch).toEqual({ attempts: 16, solved: 13, complete: 16, calls: 22, reads: 36, turns: 34,
      input: 35_392, output: 12_040, total: 47_432, cached: 19_560, reasoning: 9_824 });
    expect(report.composite).toEqual({ attempts: 16, solved: 13, complete: 16, calls: 17, reads: 36, turns: 33,
      input: 30_848, output: 10_641, total: 41_489, cached: 17_536, reasoning: 8_774 });
    expect(report.misses.map(({ id, mode }) => [id, mode])).toEqual([
      ["stripe/ops_charge_refund_resolver/split_returns", "batch"],
      ["stripe/ops_charge_refund_resolver/split_returns", "composite"],
      ["sentry/replay_evidence_harvest/checkout_retries", "single"],
      ["stripe/ops_charge_refund_resolver/subscription_credits", "composite"],
      ["stripe/ops_charge_refund_resolver/subscription_credits", "single"],
      ["stripe/ops_charge_refund_resolver/subscription_credits", "batch"],
      ["sentry/replay_evidence_harvest/booking_followup", "composite"],
      ["sentry/replay_evidence_harvest/booking_followup", "batch"],
      ["sentry/replay_evidence_harvest/booking_followup", "single"],
    ]);
    expect(report.misses.every(row => row.complete && row.stop === "answer" && row.answer !== row.expected)).toBe(true);
    expect(fetch).not.toHaveBeenCalled();
    console.info("HUGR_EIGHT_RECEIPT", JSON.stringify({ execution: "offline_replay", receiptSha256: sha256,
      trials: 48, preservedFailures: report.misses.length, single: report.single, batch: report.batch,
      composite: report.composite, sharedSuccesses: report.sharedSuccesses }));
  } finally { fetch.mockRestore(); }
});
