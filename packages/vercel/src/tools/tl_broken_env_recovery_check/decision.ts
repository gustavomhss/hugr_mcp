import { z } from "zod";

const alias = z.string().min(1).max(32).regex(/^[A-Za-z0-9_-]+$/);
const time = z.number().int().min(0).max(4_102_444_799);
const coverage = z.enum(["complete", "partial", "unavailable"]);

export const description = "Which presence requirements changed status between two builds under one environment policy? Later key aliases are separate evidence. No values, runtime checks or recovery claim.";
export const input = z.strictObject({
  project: alias.describe("Authorized project alias"),
  baseline: alias.describe("Earlier deployment alias"),
  revised: alias.describe("Later deployment alias"),
});
const keys = z.strictObject({
  target: alias, at: time, coverage, keys: z.array(alias).max(48).describe("Present key aliases only"),
});
export const source = z.strictObject({
  project: alias,
  deployments: z.array(z.strictObject({ id: alias, target: alias, buildAt: time })).max(12),
  policy: z.strictObject({
    target: alias, from: time, through: time, coverage,
    rules: z.array(z.strictObject({ key: alias, required: z.boolean().describe("False means presence forbidden") })).max(24),
  }).describe("One policy effective for both builds, inclusive Unix seconds"),
  manifests: z.array(keys.extend({ deployment: alias })).max(12).describe("Presence captured at build time in Unix seconds"),
  later: keys.extend({ build: z.literal(true).optional() }).nullable().describe("Optional independent environment capture after the revised build"),
});
const presence = z.enum(["present", "absent", "unknown"]);
const row = z.strictObject({
  key: alias, required: z.boolean(), baseline: presence, revised: presence, later: presence,
  transition: z.enum(["persistent", "new", "corrected", "consistent", "unknown"]),
});
export const answer = z.strictObject({
  decision: z.enum(["build_deviations", "build_matches", "unknown"]),
  target: alias.nullable(), clearedAtLaterBuild: z.array(alias).max(24).optional(), rows: z.array(row).max(24),
  baselineReplay: z.strictObject({
    result: z.enum(["all_rules_match", "deviations_remain", "inconclusive"]),
    wouldClear: z.array(alias).max(24), wouldReintroduce: z.array(alias).max(24),
    wouldPersist: z.array(alias).max(24), unresolved: z.array(alias).max(24),
  }).optional().describe("Presence only if the exact baseline manifest replaced the revised one under this policy."),
  issues: z.array(z.enum(["scope", "deployment", "policy", "policy_partial", "baseline_manifest",
    "revised_manifest", "later_scope_or_time"])).max(7),
});
type Answer = z.infer<typeof answer>;
type Keys = z.infer<typeof keys>;
function observe(s: Keys | undefined, key: string): z.infer<typeof presence> {
  if (!s || s.coverage === "unavailable") return "unknown";
  if (s.keys.includes(key)) return "present";
  return s.coverage === "complete" ? "absent" : "unknown";
}

export function analyze(query: z.infer<typeof input>, data: z.infer<typeof source>): Answer {
  const q = input.parse(query);
  const { project, deployments, manifests, policy, later } = source.parse(data);
  const stop = (issue: Answer["issues"][number]): Answer =>
    ({ decision: "unknown", target: null, rows: [], issues: [issue] });
  if (project !== q.project) return stop("scope");
  function find(id: string) {
    const selected = deployments.filter(d => d.id === id);
    return selected.length === 1 ? selected[0] : undefined;
  }
  const a = find(q.baseline), b = find(q.revised);
  if (!a || !b || a.target !== b.target || a.buildAt >= b.buildAt) return stop("deployment");
  if (policy.target !== a.target || policy.from > a.buildAt || policy.through < b.buildAt ||
    policy.coverage === "unavailable" || new Set(policy.rules.map(r => r.key)).size !== policy.rules.length) return stop("policy");
  const issues: Answer["issues"] = [];
  if (policy.coverage !== "complete") issues.push("policy_partial");
  function bind(d: typeof deployments[number], issue: "baseline_manifest" | "revised_manifest") {
    const candidates = manifests.filter(m => m.deployment === d.id);
    const m = candidates[0];
    const valid = candidates.length === 1 && m && m.target === d.target && m.at === d.buildAt;
    if (!valid || m?.coverage !== "complete") issues.push(issue);
    return valid ? m : undefined;
  }
  const first = bind(a, "baseline_manifest"), second = bind(b, "revised_manifest");
  const subsequent = later && later.target === a.target && later.at > b.buildAt ? later : undefined;
  if (later && !subsequent) issues.push("later_scope_or_time");
  const rows = policy.rules.map<z.infer<typeof row>>(({ key, required }) => {
    const baseline = observe(first, key), revised = observe(second, key);
    const expected = required ? "present" : "absent";
    const transition = baseline === "unknown" || revised === "unknown" ? "unknown"
      : revised !== expected ? (baseline !== expected ? "persistent" : "new")
      : baseline !== expected ? "corrected" : "consistent";
    return { key, required, baseline, revised, later: observe(subsequent, key), transition };
  });
  const deviation = rows.some(r => r.revised !== "unknown" && (r.revised === "present") !== r.required);
  const decision = deviation ? "build_deviations" : rows.length && second?.coverage === "complete"
    && policy.coverage === "complete" ? "build_matches" : "unknown";
  const followup = subsequent?.build && subsequent.at <= policy.through && policy.coverage === "complete"
    ? { clearedAtLaterBuild: rows.filter(r => r.revised !== "unknown" && r.later !== "unknown" &&
      (r.revised === "present") !== r.required && (r.later === "present") === r.required).map(r => r.key) }
    : {};
  // A regression alone does not justify reverting a build. The old manifest
  // can reintroduce other violations, even when the revised build fixed them.
  const keysFor = (transition: typeof rows[number]["transition"]) =>
    rows.filter(r => r.transition === transition).map(r => r.key).sort();
  const violates = rows.some(r => r.baseline !== "unknown" && (r.baseline === "present") !== r.required);
  const baselineReplay = {
    result: violates ? "deviations_remain" : rows.length && policy.coverage === "complete" &&
      rows.every(r => r.baseline !== "unknown") ? "all_rules_match" : "inconclusive",
    wouldClear: keysFor("new"), wouldReintroduce: keysFor("corrected"),
    wouldPersist: keysFor("persistent"), unresolved: keysFor("unknown"),
  };
  return answer.parse({ decision, target: a.target, rows, issues, baselineReplay, ...followup });
}
