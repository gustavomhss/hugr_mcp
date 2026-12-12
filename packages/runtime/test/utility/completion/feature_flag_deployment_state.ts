// Synthetic local capture. No provider request or precomputed findings.
import { type Read, ReadFailure } from "../replay.js";
export const description = "Compare observed release flags to selected expectations, keeping absence distinct from disabled.";
export const limitation = /rollout readiness unknown/;
export const host = { scopeAlias: "release-a", capturedAt: 1700000100 };
const args = { scopeAlias: "release-a" };
const banner = { alias: "banner", state: "disabled" };
const absent = { alias: "banner", state: "confirmed_absent" };
const layout = { alias: "layout", state: "enabled" };
const base = { ...host, role: "baseline", selectionState: "complete", flags: [layout, banner] };
const current = { ...host, role: "current", selectionState: "complete", flags: [absent, layout] };
const query = { ...args, capturedAt: "1700000100" };
const before = (result: unknown): Read => ({ path: "fixture:vercel/ui-baseline", query, result });
const after = (result: unknown): Read => ({ path: "fixture:vercel/ui-current", query, result });
export const cases: { name: string; args: Record<string, string | number | boolean>; reads: Read[]; expected: string }[] = [
  { name: "absence", args, reads: [before({ ...base, note: "private-fixture" }), after(current)],
    expected: "complete selection, matched 1, different 1 (banner), unknown 0, rollout readiness unknown" },
  { name: "incomplete", args, reads: [before(base), after({ ...current, selectionState: "partial", flags: [layout] })],
    expected: "partial selection, matched 1, different 0, unknown 1, rollout readiness unknown" },
  { name: "no_comparison", args, reads: [before({ ...base, flags: [{ ...banner, state: "unknown" }] }), after({ ...current, flags: [absent] })],
    expected: "complete selection, matched 0, different 0, unknown 1, rollout readiness unknown" },
  { name: "wrong_time", args, reads: [before({ ...base, capturedAt: 1700000099 })],
    expected: "unavailable:scope_mismatch, rollout readiness unknown" },
  { name: "duplicates", args, reads: [before({ ...base, flags: [banner, banner] })],
    expected: "unavailable:malformed, rollout readiness unknown" },
  { name: "timeout", args, reads: [before(base), after(new ReadFailure("timeout"))],
    expected: "unavailable:timeout, rollout readiness unknown" },
];
