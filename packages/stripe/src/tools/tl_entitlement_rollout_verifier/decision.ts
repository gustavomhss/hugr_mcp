import { z } from "zod";

export const description = "Which distinct subscribers eligible for a feature have confirmed absence at the cutoff? Joins active plan grants and subscriptions to exact-time entitlement observations. Bound the total exposed cohort despite missing lookups. No access test.";
const alias = z.string().min(1).max(24).regex(/^[A-Za-z0-9_-]+$/);
const time = z.number().int().min(0).max(4_102_444_799);
const coverage = z.enum(["complete", "partial", "unavailable"]);
export const input = z.strictObject({
  feature: alias.describe("Feature alias"),
  asOf: time.describe("Entitlement capture in Unix seconds"),
});
const interval = { id: alias, plan: alias, start: time, end: time.nullable() };
export const source = z.strictObject({
  account: alias, through: time.describe("Last covered Unix second for plan grants and subscriptions"),
  grants: z.strictObject({
    coverage, rows: z.array(z.strictObject({ ...interval, feature: alias })).max(32),
  }).describe("Additive plan-to-feature grants, start inclusive, end exclusive, null for open-ended"),
  subscriptions: z.strictObject({
    coverage, rows: z.array(z.strictObject({ ...interval, recipient: alias })).max(64),
  }).describe("Active subscription intervals, start inclusive, end exclusive, null for open-ended"),
  observations: z.strictObject({
    coverage, rows: z.array(z.strictObject({
      recipient: alias, feature: alias, at: time,
      result: z.enum(["present", "confirmed_absent", "timeout", "rate_limited", "upstream_failed", "access_denied", "unknown"]),
    })).max(96),
  }).describe("Individual recipient and feature lookups. Only explicit complete negatives are confirmed absent"),
});
const n = z.number().int().min(0).max(64);
const ids = z.array(alias).max(64);
const recipient = z.strictObject({
  recipient: alias, subscriptionIds: ids,
  result: z.enum(["present", "confirmed_absent", "unknown"]),
  reason: z.enum(["observed", "missing", "inconclusive", "conflict", "unavailable"]),
});
export const answer = z.strictObject({
  status: z.enum(["complete", "partial", "eligibility_unknown"]),
  issues: z.array(z.enum(["stale", "incomplete_eligibility", "invalid_interval", "identity_conflict",
    "incomplete_lookups", "unresolved_recipient"])).max(6),
  recipients: z.array(recipient).max(64),
  eligible: n.nullable(), comparable: n, confirmedAbsent: ids, unknown: ids,
  absentPercentOfComparable: z.number().min(0).max(100).nullable(),
  absenceBounds: z.strictObject({
    minRecipients: n, maxRecipients: n, minSubscriptions: n, maxSubscriptions: n,
    minPercentOfEligible: z.number().min(0).max(100).nullable(),
    maxPercentOfEligible: z.number().min(0).max(100).nullable(),
    recheckBySubscriptionCount: ids,
  }).optional(),
});

type Data = z.infer<typeof source>;
type Issue = z.infer<typeof answer>["issues"][number];
type Interval = Data["grants"]["rows"][number] | Data["subscriptions"]["rows"][number];

// Each stable row identity describes one interval. Replayed records are harmless.
function active<T extends Interval>(rows: T[], at: number, issues: Set<Issue>) {
  const byId = new Map<string, T>();
  for (const row of rows) {
    if (row.end !== null && row.end <= row.start) issues.add("invalid_interval");
    const other = byId.get(row.id);
    if (other && (row.plan !== other.plan || row.start !== other.start || row.end !== other.end ||
      ("feature" in row && "feature" in other && row.feature !== other.feature) ||
      ("recipient" in row && "recipient" in other && row.recipient !== other.recipient))) issues.add("identity_conflict");
    byId.set(row.id, row);
  }
  return [...byId.values()].filter(r => r.start <= at && (r.end === null || at < r.end));
}

export function analyze(query: z.infer<typeof input>, data: Data): z.infer<typeof answer> {
  const { feature, asOf } = input.parse(query);
  const { through, grants, subscriptions, observations } = source.parse(data);
  const issues = new Set<Issue>();
  if (through < asOf) issues.add("stale");
  if (grants.coverage !== "complete" || subscriptions.coverage !== "complete") issues.add("incomplete_eligibility");
  const plans = new Set(active(grants.rows, asOf, issues).filter(r => r.feature === feature).map(r => r.plan));
  const subscriptionsAtCutoff = active(subscriptions.rows, asOf, issues);
  if (issues.size) return answer.parse({
    status: "eligibility_unknown", issues: [...issues].sort(), recipients: [], eligible: null,
    comparable: 0, confirmedAbsent: [], unknown: [], absentPercentOfComparable: null,
  });

  const eligible = new Map<string, string[]>();
  for (const sub of subscriptionsAtCutoff) {
    if (!plans.has(sub.plan)) continue;
    const ids = eligible.get(sub.recipient) ?? [];
    ids.push(sub.id);
    eligible.set(sub.recipient, ids);
  }
  if (observations.coverage !== "complete") issues.add("incomplete_lookups");
  const recipients = [...eligible.keys()].sort().map((key): z.infer<typeof recipient> => {
    const base = { recipient: key, subscriptionIds: eligible.get(key)!.sort() };
    const results = new Set(observations.rows.filter(r =>
      r.recipient === key && r.feature === feature && r.at === asOf).map(r => r.result));
    if (observations.coverage === "unavailable") return { ...base, result: "unknown", reason: "unavailable" };
    if (!results.size) return { ...base, result: "unknown", reason: "missing" };
    if (results.size > 1) return { ...base, result: "unknown", reason: "conflict" };
    if (results.has("confirmed_absent")) return { ...base, result: "confirmed_absent", reason: "observed" };
    if (results.has("present")) return { ...base, result: "present", reason: "observed" };
    return { ...base, result: "unknown", reason: "inconclusive" };
  });
  const confirmedAbsent = recipients.filter(r => r.result === "confirmed_absent").map(r => r.recipient);
  const unknown = recipients.filter(r => r.result === "unknown").map(r => r.recipient);
  if (unknown.length) issues.add("unresolved_recipient");
  const comparable = recipients.length - unknown.length;
  // Missing lookups need not be random. Bound the full eligible cohort
  // with every unresolved lookup present vs absent. Preserve separate
  // recipient and subscription denominators, including multi-plan grants.
  const minRecipients = confirmedAbsent.length, maxRecipients = minRecipients + unknown.length;
  const subscriptionsFor = (id: string) => eligible.get(id)!.length;
  const subscribed = (ids: string[]) => ids.reduce((total, id) => total + subscriptionsFor(id), 0);
  const minSubscriptions = subscribed(confirmedAbsent);
  const absenceBounds = {
    minRecipients, maxRecipients, minSubscriptions, maxSubscriptions: minSubscriptions + subscribed(unknown),
    minPercentOfEligible: recipients.length ? 100 * minRecipients / recipients.length : null,
    maxPercentOfEligible: recipients.length ? 100 * maxRecipients / recipients.length : null,
    recheckBySubscriptionCount: [...unknown].sort((a, b) => subscriptionsFor(b) - subscriptionsFor(a)),
  };
  return answer.parse({
    absenceBounds,
    status: issues.size ? "partial" : "complete", issues: [...issues].sort(), recipients,
    eligible: recipients.length, comparable, confirmedAbsent, unknown,
    absentPercentOfComparable: comparable ? 100 * confirmedAbsent.length / comparable : null,
  });
}
