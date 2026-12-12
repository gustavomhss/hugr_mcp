// Bounded, supplied audit/member/token references. No live account investigation.
import { z } from "zod";
import {
  observationId, epochSeconds, sourceState, compare, pct, snapshotReport,
  type SnapshotReport,
} from "@hugr-datadog/shared/protocol/snapshot";

export const TOOL = "cf_account_actor_reference_snapshot";
const nullableAlias = observationId.nullable();
const nullableTime = epochSeconds.nullable();
const auditRow = z.strictObject({
  alias: observationId, actorKind: z.enum(["member", "token", "other", "unknown"]),
  actorAlias: nullableAlias, occurredAt: nullableTime, actionAlias: nullableAlias,
  actionResult: z.enum(["success", "failure", "other", "unknown"]),
});
const memberRow = z.strictObject({
  alias: observationId, actorAlias: nullableAlias,
  status: z.enum(["accepted", "pending", "other", "unknown"]), twoFactorEnabled: z.boolean().nullable(),
});
const tokenRow = z.strictObject({
  alias: observationId, actorAlias: nullableAlias, status: z.enum(["active", "disabled", "expired", "other", "unknown"]),
});
const sourceMeta = { state: sourceState, accountAlias: nullableAlias, observedAt: nullableTime };
const context = {
  scopeAlias: observationId, accountAlias: observationId, capturedAt: epochSeconds,
  basis: z.literal("supplied_account_actor_references"), windowStart: epochSeconds, windowEnd: epochSeconds,
};
export const AccountActorReferenceInput = z.strictObject({
  ...context,
  audit: z.strictObject({ ...sourceMeta, records: z.array(auditRow).max(8) }),
  members: z.strictObject({ ...sourceMeta, records: z.array(memberRow).max(8) }),
  tokens: z.strictObject({ ...sourceMeta, records: z.array(tokenRow).max(8) }),
}).superRefine((s, ctx) => {
  if (s.windowStart > s.windowEnd) ctx.addIssue({ code: "custom", path: ["windowEnd"], message: "Window must be ordered" });
  for (const key of ["audit", "members", "tokens"] as const) {
    const source = s[key];
    if (source.state === "unavailable" && (source.accountAlias !== null || source.observedAt !== null || source.records.length)) {
      ctx.addIssue({ code: "custom", path: [key], message: "Unavailable source cannot assert identity, time or records" });
    }
    if (new Set(source.records.map(r => r.alias)).size !== source.records.length) {
      ctx.addIssue({ code: "custom", path: [key, "records"], message: "Record aliases must be unique within their collection" });
    }
  }
});
type Input = z.infer<typeof AccountActorReferenceInput>;
const identitySchema = z.enum(["matched", "mismatch", "unknown"]);
const index = z.number().int().min(0).max(7);
const count = z.number().int().min(0).max(8);
const pairCount = z.number().int().min(0).max(64);
const offset = z.number().int().min(-4_102_444_799).max(4_102_444_799).nullable();
const referenceSchema = z.enum(["present", "not_observed", "unknown", "not_applicable"]);
const reasonSchema = z.enum([
  "other_actor_kind", "audit_scope_mismatch", "audit_scope_unknown", "actor_kind_unknown",
  "inventory_unavailable", "inventory_scope_mismatch", "inventory_scope_unknown", "actor_alias_unknown",
  "matching_actor_alias", "inventory_actor_alias_unknown", "inventory_partial", "complete_inventory_no_match",
]);
const auditFinding = auditRow.extend({
  captureOffsetSeconds: offset, windowMembership: z.enum(["inside", "outside", "unknown"]),
  rawMemberIndexes: z.array(index).max(8), rawTokenIndexes: z.array(index).max(8),
  reference: referenceSchema, reason: reasonSchema,
});
const memberFinding = memberRow.extend({ rawEventIndexes: z.array(index).max(8) });
const tokenFinding = tokenRow.extend({ rawEventIndexes: z.array(index).max(8) });
const derivedMeta = { scopeIdentity: identitySchema, captureOffsetSeconds: offset };
const findingsShape = z.strictObject({
  ...context,
  audit: z.strictObject({ ...sourceMeta, records: z.array(auditFinding).max(8), ...derivedMeta }),
  members: z.strictObject({ ...sourceMeta, records: z.array(memberFinding).max(8), ...derivedMeta }),
  tokens: z.strictObject({ ...sourceMeta, records: z.array(tokenFinding).max(8), ...derivedMeta }),
  unusedMemberIndexes: z.array(index).max(8), unusedTokenIndexes: z.array(index).max(8),
  summary: z.strictObject({
    auditEvents: count, memberRecords: count, tokenRecords: count,
    presentReferences: count, notObservedReferences: count, unresolvedReferences: count, notApplicableEvents: count,
    insideWindowEvents: count, outsideWindowEvents: count, unknownTimeEvents: count,
    successfulActions: count, failedActions: count, otherActions: count, unknownActions: count,
    memberAliasMatches: pairCount, tokenAliasMatches: pairCount,
    referencedMemberRecords: count, referencedTokenRecords: count,
    twoFactorEnabledMembers: count, twoFactorDisabledMembers: count, unknownTwoFactorMembers: count,
    activeTokens: count, disabledTokens: count, expiredTokens: count, otherStatusTokens: count, unknownStatusTokens: count,
  }),
  presentReferenceSharePercent: z.number().min(0).max(100).nullable(),
  referenceComparisonCoverage: z.number().min(0).max(1).nullable(), dataQuality: sourceState,
});
type Findings = z.infer<typeof findingsShape>;
type Identity = z.infer<typeof identitySchema>;
function scope(account: string | null, focal: string): Identity {
  return account === null ? "unknown" : account === focal ? "matched" : "mismatch";
}
const age = (capturedAt: number, at: number | null) => at === null ? null : capturedAt - at;
function sourceGap(s: Input, key: "audit" | "members" | "tokens"): boolean {
  const source = s[key];
  if (source.state !== "complete" || scope(source.accountAlias, s.accountAlias) !== "matched" || source.observedAt === null) return true;
  if (key === "audit") return s.audit.records.some(r => r.occurredAt === null || r.actionAlias === null
    || r.actionResult === "unknown" || r.actorKind === "unknown"
    || ((r.actorKind === "member" || r.actorKind === "token") && r.actorAlias === null));
  if (key === "members") return s.members.records.some(r => r.actorAlias === null || r.status === "unknown" || r.twoFactorEnabled === null);
  return s.tokens.records.some(r => r.actorAlias === null || r.status === "unknown");
}
function classify(s: Input, row: Input["audit"]["records"][number], matches: number): {
  reference: z.infer<typeof referenceSchema>; reason: z.infer<typeof reasonSchema>;
} {
  let reason: z.infer<typeof reasonSchema>;
  const inventory = row.actorKind === "member" ? s.members : s.tokens;
  if (row.actorKind === "other") reason = "other_actor_kind";
  else if (scope(s.audit.accountAlias, s.accountAlias) === "mismatch") reason = "audit_scope_mismatch";
  else if (scope(s.audit.accountAlias, s.accountAlias) === "unknown") reason = "audit_scope_unknown";
  else if (row.actorKind === "unknown") reason = "actor_kind_unknown";
  else if (inventory.state === "unavailable") reason = "inventory_unavailable";
  else if (scope(inventory.accountAlias, s.accountAlias) === "mismatch") reason = "inventory_scope_mismatch";
  else if (scope(inventory.accountAlias, s.accountAlias) === "unknown") reason = "inventory_scope_unknown";
  else if (row.actorAlias === null) reason = "actor_alias_unknown";
  else if (matches > 0) reason = "matching_actor_alias";
  else if (inventory.records.some(r => r.actorAlias === null)) reason = "inventory_actor_alias_unknown";
  else if (inventory.state === "partial") reason = "inventory_partial";
  else reason = "complete_inventory_no_match";
  return { reference: reason === "other_actor_kind" ? "not_applicable" : reason === "matching_actor_alias" ? "present"
    : reason === "complete_inventory_no_match" ? "not_observed" : "unknown", reason };
}
function derive(s: Input): Findings {
  const members: z.infer<typeof memberFinding>[] = [...s.members.records].sort((a, b) => compare(a.alias, b.alias))
    .map(r => ({ ...r, rawEventIndexes: [] }));
  const tokens: z.infer<typeof tokenFinding>[] = [...s.tokens.records].sort((a, b) => compare(a.alias, b.alias))
    .map(r => ({ ...r, rawEventIndexes: [] }));
  const audit: z.infer<typeof auditFinding>[] = [...s.audit.records].sort((a, b) => compare(a.alias, b.alias)).map((r, eventIndex) => {
    const rawMemberIndexes = r.actorKind === "member" && r.actorAlias !== null
      ? members.flatMap((m, i) => m.actorAlias !== null && m.actorAlias === r.actorAlias ? [i] : []) : [];
    const rawTokenIndexes = r.actorKind === "token" && r.actorAlias !== null
      ? tokens.flatMap((t, i) => t.actorAlias !== null && t.actorAlias === r.actorAlias ? [i] : []) : [];
    for (const i of rawMemberIndexes) members[i]!.rawEventIndexes.push(eventIndex);
    for (const i of rawTokenIndexes) tokens[i]!.rawEventIndexes.push(eventIndex);
    return { ...r, captureOffsetSeconds: age(s.capturedAt, r.occurredAt),
      windowMembership: r.occurredAt === null ? "unknown" : r.occurredAt >= s.windowStart && r.occurredAt <= s.windowEnd ? "inside" : "outside",
      rawMemberIndexes, rawTokenIndexes, ...classify(s, r, rawMemberIndexes.length + rawTokenIndexes.length) };
  });
  const presentReferences = audit.filter(r => r.reference === "present").length;
  const notObservedReferences = audit.filter(r => r.reference === "not_observed").length;
  const unresolvedReferences = audit.filter(r => r.reference === "unknown").length;
  const determinate = presentReferences + notObservedReferences;
  return {
    scopeAlias: s.scopeAlias, accountAlias: s.accountAlias, capturedAt: s.capturedAt, basis: s.basis,
    windowStart: s.windowStart, windowEnd: s.windowEnd,
    audit: { ...s.audit, records: audit, scopeIdentity: scope(s.audit.accountAlias, s.accountAlias), captureOffsetSeconds: age(s.capturedAt, s.audit.observedAt) },
    members: { ...s.members, records: members, scopeIdentity: scope(s.members.accountAlias, s.accountAlias), captureOffsetSeconds: age(s.capturedAt, s.members.observedAt) },
    tokens: { ...s.tokens, records: tokens, scopeIdentity: scope(s.tokens.accountAlias, s.accountAlias), captureOffsetSeconds: age(s.capturedAt, s.tokens.observedAt) },
    unusedMemberIndexes: members.flatMap((r, i) => r.rawEventIndexes.length ? [] : [i]),
    unusedTokenIndexes: tokens.flatMap((r, i) => r.rawEventIndexes.length ? [] : [i]),
    summary: {
      auditEvents: audit.length, memberRecords: members.length, tokenRecords: tokens.length,
      presentReferences, notObservedReferences, unresolvedReferences, notApplicableEvents: audit.filter(r => r.reference === "not_applicable").length,
      insideWindowEvents: audit.filter(r => r.windowMembership === "inside").length,
      outsideWindowEvents: audit.filter(r => r.windowMembership === "outside").length,
      unknownTimeEvents: audit.filter(r => r.windowMembership === "unknown").length,
      successfulActions: audit.filter(r => r.actionResult === "success").length, failedActions: audit.filter(r => r.actionResult === "failure").length,
      otherActions: audit.filter(r => r.actionResult === "other").length, unknownActions: audit.filter(r => r.actionResult === "unknown").length,
      memberAliasMatches: audit.reduce((n, r) => n + r.rawMemberIndexes.length, 0),
      tokenAliasMatches: audit.reduce((n, r) => n + r.rawTokenIndexes.length, 0),
      referencedMemberRecords: members.filter(r => r.rawEventIndexes.length > 0).length,
      referencedTokenRecords: tokens.filter(r => r.rawEventIndexes.length > 0).length,
      twoFactorEnabledMembers: members.filter(r => r.twoFactorEnabled === true).length,
      twoFactorDisabledMembers: members.filter(r => r.twoFactorEnabled === false).length,
      unknownTwoFactorMembers: members.filter(r => r.twoFactorEnabled === null).length,
      activeTokens: tokens.filter(r => r.status === "active").length, disabledTokens: tokens.filter(r => r.status === "disabled").length,
      expiredTokens: tokens.filter(r => r.status === "expired").length, otherStatusTokens: tokens.filter(r => r.status === "other").length,
      unknownStatusTokens: tokens.filter(r => r.status === "unknown").length,
    },
    presentReferenceSharePercent: determinate ? pct(presentReferences, determinate) : null,
    referenceComparisonCoverage: audit.length ? determinate / audit.length : null,
    dataQuality: [s.audit.state, s.members.state, s.tokens.state].every(x => x === "unavailable") ? "unavailable"
      : sourceGap(s, "audit") || sourceGap(s, "members") || sourceGap(s, "tokens") || unresolvedReferences > 0 ? "partial" : "complete",
  };
}
export const AccountActorReferenceFindings = findingsShape.superRefine((f, ctx) => {
  const parsed = AccountActorReferenceInput.safeParse({
    scopeAlias: f.scopeAlias, accountAlias: f.accountAlias, capturedAt: f.capturedAt, basis: f.basis,
    windowStart: f.windowStart, windowEnd: f.windowEnd,
    audit: { state: f.audit.state, accountAlias: f.audit.accountAlias, observedAt: f.audit.observedAt,
      records: f.audit.records.map(({ alias, actorKind, actorAlias, occurredAt, actionAlias, actionResult }) => ({ alias, actorKind, actorAlias, occurredAt, actionAlias, actionResult })) },
    members: { state: f.members.state, accountAlias: f.members.accountAlias, observedAt: f.members.observedAt,
      records: f.members.records.map(({ alias, actorAlias, status, twoFactorEnabled }) => ({ alias, actorAlias, status, twoFactorEnabled })) },
    tokens: { state: f.tokens.state, accountAlias: f.tokens.accountAlias, observedAt: f.tokens.observedAt,
      records: f.tokens.records.map(({ alias, actorAlias, status }) => ({ alias, actorAlias, status })) },
  });
  if (!parsed.success || JSON.stringify(f) !== JSON.stringify(derive(parsed.data))) {
    ctx.addIssue({ code: "custom", message: "Findings must retain canonical observations, scoped references, reciprocal witnesses, time context, exact counts and quality" });
  }
});
export function assessAccountActorReference(raw: unknown, now: () => Date = () => new Date()): SnapshotReport<Findings> {
  const s = AccountActorReferenceInput.parse(raw);
  const findings = AccountActorReferenceFindings.parse(derive(s));
  if (findings.presentReferenceSharePercent === null) return { kind: "not_scored", reason: "insufficient_evidence", findings };
  const confidence = findings.referenceComparisonCoverage!;
  const partial = findings.dataQuality !== "complete";
  const determinate = findings.summary.presentReferences + findings.summary.notObservedReferences;
  return snapshotReport({
    tool: TOOL,
    scope: { scope: s.scopeAlias, account: s.accountAlias, captured_at: s.capturedAt, window_start: s.windowStart, window_end: s.windowEnd, source: "supplied audit, member and token references" },
    decision: {
      verdict: partial ? "partial_account_actor_references" : "observed_account_actor_references",
      headline: `${findings.summary.presentReferences} / ${determinate} determinate supplied audit references have an inventory alias witness.`,
      score: findings.presentReferenceSharePercent,
      score_semantics: "Present / determinate supplied actor references (%). A descriptive alias comparison, not unique attribution, authorization, token use, compromise probability or authentication success.",
      confidence, counts: findings.summary,
      rationale: [
        "Actor kind selects the member or token namespace. Both collection account identities must match; any exact alias witness establishes supplied reference presence.",
        "A negative requires complete selected inventory with known join keys. Multiple matches, raw cross-scope witnesses and unknown observations remain explicit.",
        "Confidence is determinate references / all supplied audit rows. Window membership, action outcomes, status and configured 2FA remain independent context.",
      ],
    },
    sources: [
      { source: "supplied_account_audit", status: sourceGap(s, "audit") ? "degraded" : "ok", records: s.audit.records.length },
      { source: "supplied_account_members", status: sourceGap(s, "members") ? "degraded" : "ok", records: s.members.records.length },
      { source: "supplied_account_tokens", status: sourceGap(s, "tokens") ? "degraded" : "ok", records: s.tokens.records.length },
    ],
    degraded: partial ? [{ source: s.basis, code: "partial_data", reason: "Incomplete selections, unknown metadata or unresolved scoped references remain visible.",
      impact: "Only determinate supplied actor references enter the share; context gaps do not invent attribution.", confidence_penalty: 1 - confidence }] : [],
    affected: [], impact: "Supplied alias references and independent metadata only. No account compromise, actor authentication, authorization, live token activity or operational impact is established.",
    skillPath: "packages/cloudflare/src/tools/tl_account_security_investigation/MIGRATION.md",
    rules: [
      "Supply up to eight audit rows, eight member rows and eight token rows. Completeness is caller-declared selection metadata, not independently verified account coverage.",
      "Actor aliases are explicitly normalized join keys. Member IDs, user IDs, token IDs, names, emails and prefixes are not inferred to be interchangeable. All duplicate actor witnesses remain.",
      "The explicit closed window is descriptive; it never filters reference presence. Known future times, false 2FA, status labels and all unscored findings remain available.",
      "Use consistent non-sensitive aliases. Syntax cannot establish anonymization, authorization or provenance. No provider calls, credentials, file access, probes, persistence or mutations occur.",
    ], findings,
  }, now);
}
