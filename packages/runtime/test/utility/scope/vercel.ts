import { type Read, ReadFailure } from "../replay.js";

// Local synthetic fixture port only. No Vercel API or project data.
// Two ordered manifests for four fixed UI aliases (theme, locale, density, font).
// Contract: packages/vercel/src/tools/tl_broken_env_recovery_check/MIGRATION.md.
// Only affirmative absence counts. Omitted aliases remain unknown.
const binding = { scopeAlias: "ui_a", target: "preview" };
const args = { baselineAt: 1700000000, currentAt: 1700003600 };
export const host = { ...binding, ...args };
const pair = (baseline: unknown, current: unknown): Read[] => [
  { path: "fixture:ui-presence", query: { ...binding, at: "1700000000" }, result: baseline },
  { path: "fixture:ui-presence", query: { ...binding, at: "1700003600" }, result: current },
];
const p = "present", a = "confirmed_absent";
const before = { ...binding, at: args.baselineAt, presence: { u1: p, u2: a, u3: a, u4: p }, label: "private-fixture" };
const after = { ...binding, at: args.currentAt, presence: { u2: p, u1: a, u3: a, u4: p } };

export const cases: {
  name: string; args: Record<string, string | number | boolean>; reads: Read[]; expected: string;
}[] = [
  { name: "ui-presence-transitions", args, reads: pair(before, after),
    expected: "UI fixtures only | paired=4/4 added=1 removed=1 current absent=2/4" },
  { name: "unchanged-ui", args, reads: pair(before, { ...after, presence: before.presence }),
    expected: "UI fixtures only | paired=4/4 added=0 removed=0 current absent=2/4" },
  { name: "partial-ui", args, reads: pair({ ...before, presence: { u1: p, u2: "unknown", u3: a } },
    { ...after, presence: { u1: a, u2: a, u4: p } }),
    expected: "UI fixtures only | paired=1/4 added=0 removed=1 current absent=2/3" },
  { name: "no-current-observations", args, reads: pair(before, { ...after, presence: {} }),
    expected: "UI fixtures only | paired=0/4 changes unknown current absent=unknown" },
  { name: "wrong-baseline-time", args, reads: pair({ ...before, at: args.currentAt }, after),
    expected: "UI fixtures only | paired=0/4 changes unknown current absent=2/4 baseline=scope_mismatch" },
  { name: "current-timeout", args, reads: pair(before, new ReadFailure("timeout")),
    expected: "UI fixtures only | paired=0/4 changes unknown current absent=unknown current=timeout" },
];
