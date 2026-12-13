import { z } from "zod";

export const description = "Compare observed canary and stable request error percentages in matching stage windows, with canary checks alongside. Minimum volume is not statistical significance or rollout approval.";

const alias = z.string().min(1).max(40).regex(/^[A-Za-z0-9][A-Za-z0-9_-]*$/);
const time = z.int().min(0).max(253402300799);
const interval = { start: time.describe("Inclusive Unix seconds"), end: time.describe("Exclusive Unix seconds") };
const count = z.int().min(0).max(1_000_000);
const scope = { project: alias, stage: alias };
export const input = z.strictObject({
  project: alias.describe("Authorized project alias"),
  stage: alias.describe("Unique rollout stage instance alias within this project"),
  minimumRequests: z.int().min(1).max(16_000_000).describe("Minimum requests per deployment across aligned intervals"),
});

const release = z.strictObject({
  ...scope, role: z.enum(["canary", "stable"]), deployment: alias, ...interval,
}).refine(r => r.start < r.end);
const bucket = z.strictObject({
  project: alias, deployment: alias, ...interval, requests: count, errors: count,
}).refine(r => r.start < r.end && r.errors <= r.requests);
const check = z.strictObject({
  ...scope, deployment: alias, check: alias,
  state: z.enum(["passed", "failed", "skipped", "pending", "unknown"]),
});

const measured = z.strictObject({
  releasesComplete: z.boolean(), trafficComplete: z.boolean(), checksComplete: z.boolean(),
  releases: z.array(release).max(8).describe("Stage assignment records for one rollout stage"),
  traffic: z.array(bucket).max(32).describe("Disjoint buckets per deployment, same request population and error definition"),
  checks: z.array(check).max(40).describe("One observation per selected canary check for the stage"),
});
const checksOnly = z.strictObject({
  mode: z.literal("checks_only"), ...scope, checks: z.array(check).max(40),
}).refine(d => d.checks.every(c => c.project === d.project && c.stage === d.stage && c.deployment === "canary"));
export const source = z.union([measured, checksOnly]);

const rate = z.strictObject({
  deployment: alias, requests: z.int().min(0).max(16_000_000), errors: z.int().min(0).max(16_000_000),
  errorPercent: z.number().min(0).max(100).nullable(),
});
const reason = z.enum([
  "partial_releases", "partial_traffic", "scope_mismatch", "missing_assignment", "conflicting_assignments",
  "window_mismatch", "overlapping_windows", "coverage_gap", "canary_below_minimum", "stable_below_minimum",
]);
const checkCount = z.int().min(0).max(40);
const comparison = z.enum(["canary_higher", "canary_lower", "equal", "inconclusive"]);
const points = z.number().min(-100).max(100).nullable();
export const answer = z.strictObject({
  comparison,
  windows: z.array(z.strictObject({
    ...interval, canaryRequests: count, stableRequests: count, differencePoints: points,
  })).max(16),
  adjustedDifferencePoints: points.describe("Mean canary minus stable difference weighted by window duration"),
  adjustedComparison: comparison,
  reversal: z.boolean().nullable(),
  reasons: z.array(reason).max(reason.options.length),
  canary: rate.nullable(), stable: rate.nullable(),
  differencePoints: z.number().min(-100).max(100).nullable().describe("Canary minus stable in percentage points"),
  alignedWindows: z.int().min(0).max(16),
  canaryChecks: z.strictObject({
    passed: checkCount, failed: checkCount, unresolved: checkCount, complete: z.boolean(),
  }).nullable(),
});

type Data = z.infer<typeof source>;
type Result = z.infer<typeof answer>;
function summarize(deployment: string, rows: z.infer<typeof measured>["traffic"]) {
  const requests = rows.reduce((sum, r) => sum + r.requests, 0);
  const errors = rows.reduce((sum, r) => sum + r.errors, 0);
  return { deployment, requests, errors, errorPercent: requests ? errors * 100 / requests : null };
}

function countChecks(checks: z.infer<typeof check>[], complete: boolean) {
  const names = new Set(checks.map(r => r.check));
  let passed = 0, failed = 0;
  for (const name of names) {
    const observations = checks.filter(r => r.check === name);
    if (observations.length !== 1) continue;
    if (observations[0]?.state === "passed") passed++;
    if (observations[0]?.state === "failed") failed++;
  }
  return { passed, failed, unresolved: names.size - passed - failed,
    complete: complete && names.size > 0 && names.size === checks.length };
}

const snapshotInput = input.omit({ minimumRequests: true });
export function snapshotFor(data: z.infer<typeof source>) {
  return "mode" in data ? {
    input: snapshotInput,
    description: "Count passed, failed and unresolved checks on the active canary. Traffic comparison is unavailable.",
  } : undefined;
}

export function analyze(query: z.infer<typeof input> | z.infer<typeof snapshotInput>, data: Data): Result {
  const reasons: Result["reasons"] = [];
  const result: Result = {
    comparison: "inconclusive", reasons, canary: null, stable: null,
    differencePoints: null, alignedWindows: 0, canaryChecks: null,
    windows: [], adjustedDifferencePoints: null, adjustedComparison: "inconclusive", reversal: null,
  };
  const matches = (r: z.infer<typeof checksOnly> | z.infer<typeof release> | z.infer<typeof check>) =>
    r.project === query.project && r.stage === query.stage;
  if ("mode" in data) {
    reasons.push("partial_traffic");
    if (!matches(data)) reasons.push("scope_mismatch");
    else result.canaryChecks = countChecks(data.checks, true);
    return result;
  }
  const { minimumRequests } = input.parse(query);
  if (!data.releasesComplete) reasons.push("partial_releases");
  if (!data.trafficComplete) reasons.push("partial_traffic");
  if (!data.releases.every(matches)) {
    reasons.push("scope_mismatch");
    return result;
  }
  const c = data.releases.find(r => r.role === "canary");
  const s = data.releases.find(r => r.role === "stable");
  if (!c || !s || data.releases.length !== 2 || c.deployment === s.deployment) {
    reasons.push(data.releases.length < 2 ? "missing_assignment" : "conflicting_assignments");
    return result;
  }

  // Check coverage is independent of traffic. Duplicate check identities never count as passes.
  const checks = data.checks.filter(r => matches(r) && r.deployment === c.deployment);
  result.canaryChecks = countChecks(checks, data.checksComplete && checks.length === data.checks.length);

  if (data.traffic.some(r => r.project !== query.project || (r.deployment !== c.deployment && r.deployment !== s.deployment))) {
    reasons.push("scope_mismatch");
    return result;
  }
  const bins = (deployment: string) => data.traffic.filter(r => r.deployment === deployment)
    .sort((a, b) => a.start - b.start || a.end - b.end);
  const left = bins(c.deployment), right = bins(s.deployment);
  if (c.start !== s.start || c.end !== s.end || left.length !== right.length ||
      left.some((r, i) => r.start !== right[i]?.start || r.end !== right[i]?.end || r.start < c.start || r.end > c.end)) {
    reasons.push("window_mismatch");
    return result;
  }
  let cursor = c.start;
  let gap = false;
  for (const row of left) {
    if (row.start < cursor) {
      reasons.push("overlapping_windows");
      return result;
    }
    if (row.start > cursor) gap = true;
    cursor = row.end;
  }
  if (gap || cursor !== c.end) reasons.push("coverage_gap");
  result.alignedWindows = left.length;
  if (!left.length) return result;
  const a = result.canary = summarize(c.deployment, left);
  const b = result.stable = summarize(s.deployment, right);
  if (a.requests < minimumRequests) reasons.push("canary_below_minimum");
  if (b.requests < minimumRequests) reasons.push("stable_below_minimum");
  // Accumulate the duration-weighted rate difference exactly. At most 16
  // denominators of 10^12 keep the final conversion within Number's range.
  let numerator = 0n, denominator = 1n;
  result.windows = left.map(({ start, end, requests, errors }, i) => {
    const stable = right[i]!;
    const product = requests * stable.requests;
    const diff = errors * stable.requests - stable.errors * requests;
    if (product) {
      numerator = numerator * BigInt(product) + BigInt(end - start) * BigInt(diff) * denominator;
      denominator *= BigInt(product);
    }
    return { start, end, canaryRequests: requests, stableRequests: stable.requests,
      differencePoints: product ? diff * 100 / product : null };
  });
  if (!a.requests || !b.requests) return result;
  // Each product is at most (16 * 1,000,000)^2 and exactly representable.
  const delta = a.errors * b.requests - b.errors * a.requests;
  result.differencePoints = (delta / (a.requests * b.requests)) * 100;
  if (reasons.length) return result;
  result.comparison = delta > 0 ? "canary_higher" : delta < 0 ? "canary_lower" : "equal";
  if (result.windows.every(w => w.differencePoints !== null)) {
    const duration = BigInt(c.end - c.start);
    // Scale before conversion. Guard the exact ±100 bounds against floating-point rounding.
    const adjusted = Number(numerator * 100n) / Number(denominator * duration);
    result.adjustedDifferencePoints = Math.max(-100, Math.min(100, adjusted));
    result.adjustedComparison = numerator > 0n ? "canary_higher" : numerator < 0n ? "canary_lower" : "equal";
    result.reversal = BigInt(delta) * numerator < 0n;
  }
  return result;
}
