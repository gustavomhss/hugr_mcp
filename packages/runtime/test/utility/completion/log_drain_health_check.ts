// Synthetic local capture. No provider request or precomputed findings.
import { type Read, ReadFailure } from "../replay.js";
export const description = "Summarize supplied drain settings and point-in-time probe outcomes by review category.";
export const limitation = /continuous delivery unknown/;
export const host = { scopeAlias: "drains-a", capturedAt: 1700000100, selectionAlias: "drains-a" };
const args = { selectionAlias: "drains-a" };
const path = "fixture:vercel/drain-review";
const ok = { alias: "a", configState: "complete", enabledState: "enabled", sourceState: "present", probeState: "observed_success" };
const failed = { ...ok, alias: "b", enabledState: "disabled", probeState: "observed_failure" };
const input = { scopeAlias: "drains-a", capturedAt: 1700000100, selectionState: "complete", drains: [ok, failed] };
const step = (result: unknown): Read => ({ path, query: { ...args, scopeAlias: "drains-a", capturedAt: "1700000100" }, result });
export const cases: { name: string; args: Record<string, string | number | boolean>; reads: Read[]; expected: string }[] = [
  { name: "failure_precedence", args, reads: [step({ source: path, input, note: "private-fixture" })],
    expected: "complete selection, positive 1, failed 1, disabled 0, no sources 0, unresolved 0, continuous delivery unknown" },
  { name: "partial", args, reads: [step({ source: path, input: { ...input, selectionState: "partial", drains: [{ ...ok, sourceState: "none" }, { ...failed, probeState: "not_tested" }] } })],
    expected: "partial selection, positive 0, failed 0, disabled 1, no sources 1, unresolved 0, continuous delivery unknown" },
  { name: "untested", args, reads: [step({ source: path, input: { ...input, drains: [{ ...ok, probeState: "not_tested" }] } })],
    expected: "complete selection, positive 0, failed 0, disabled 0, no sources 0, unresolved 1, continuous delivery unknown" },
  { name: "other_capture", args, reads: [step({ source: path, input: { ...input, scopeAlias: "drains-b" } })],
    expected: "unavailable:scope_mismatch, continuous delivery unknown" },
  { name: "inconsistent", args, reads: [step({ source: path, input: { ...input, drains: [{ ...ok, configState: "unavailable" }] } })],
    expected: "unavailable:malformed, continuous delivery unknown" },
  { name: "timeout", args, reads: [step(new ReadFailure("timeout"))],
    expected: "unavailable:timeout, continuous delivery unknown" },
];
