import { describe, expect, it } from "vitest";
import type { z } from "zod";
import { prepareQualifiedEnvelope } from "@hugr-datadog/shared/protocol";
import { TOOL, AccountActorReferenceInput, AccountActorReferenceFindings, assessAccountActorReference } from "./snapshot.js";

type Input = z.infer<typeof AccountActorReferenceInput>;
type Findings = z.infer<typeof AccountActorReferenceFindings>;
const now = () => new Date("2026-01-01T00:00:00Z");
const bytes = (v: unknown) => Buffer.byteLength(JSON.stringify(v), "utf8");
const base = (): Input => ({
  scopeAlias: "scope", accountAlias: "acct", capturedAt: 1000, basis: "supplied_account_actor_references", windowStart: 800, windowEnd: 1000,
  audit: { state: "complete", accountAlias: "acct", observedAt: 990, records: [
    { alias: "event_c", actorKind: "member", actorAlias: "missing", occurredAt: 1001, actionAlias: "change", actionResult: "failure" },
    { alias: "event_a", actorKind: "member", actorAlias: "actor_m", occurredAt: 900, actionAlias: "login", actionResult: "success" },
    { alias: "event_d", actorKind: "other", actorAlias: null, occurredAt: 1000, actionAlias: "system", actionResult: "other" },
    { alias: "event_b", actorKind: "token", actorAlias: "actor_t", occurredAt: 800, actionAlias: "query", actionResult: "success" },
  ] },
  members: { state: "complete", accountAlias: "acct", observedAt: 1010, records: [
    { alias: "member_c", actorAlias: "actor_m", status: "other", twoFactorEnabled: false },
    { alias: "member_a", actorAlias: "actor_m", status: "accepted", twoFactorEnabled: true },
    { alias: "member_b", actorAlias: "other_actor", status: "pending", twoFactorEnabled: false },
  ] },
  tokens: { state: "complete", accountAlias: "acct", observedAt: 900, records: [
    { alias: "token_b", actorAlias: "unused_actor", status: "active" },
    { alias: "token_a", actorAlias: "actor_t", status: "disabled" },
  ] },
});
// Complete manual findings; no implementation helper constructs this expectation.
const expected = (): Findings => ({
  scopeAlias: "scope", accountAlias: "acct", capturedAt: 1000, basis: "supplied_account_actor_references", windowStart: 800, windowEnd: 1000,
  audit: { state: "complete", accountAlias: "acct", observedAt: 990, records: [
    { alias: "event_a", actorKind: "member", actorAlias: "actor_m", occurredAt: 900, actionAlias: "login", actionResult: "success",
      captureOffsetSeconds: 100, windowMembership: "inside", rawMemberIndexes: [0, 2], rawTokenIndexes: [], reference: "present", reason: "matching_actor_alias" },
    { alias: "event_b", actorKind: "token", actorAlias: "actor_t", occurredAt: 800, actionAlias: "query", actionResult: "success",
      captureOffsetSeconds: 200, windowMembership: "inside", rawMemberIndexes: [], rawTokenIndexes: [0], reference: "present", reason: "matching_actor_alias" },
    { alias: "event_c", actorKind: "member", actorAlias: "missing", occurredAt: 1001, actionAlias: "change", actionResult: "failure",
      captureOffsetSeconds: -1, windowMembership: "outside", rawMemberIndexes: [], rawTokenIndexes: [], reference: "not_observed", reason: "complete_inventory_no_match" },
    { alias: "event_d", actorKind: "other", actorAlias: null, occurredAt: 1000, actionAlias: "system", actionResult: "other",
      captureOffsetSeconds: 0, windowMembership: "inside", rawMemberIndexes: [], rawTokenIndexes: [], reference: "not_applicable", reason: "other_actor_kind" },
  ], scopeIdentity: "matched", captureOffsetSeconds: 10 },
  members: { state: "complete", accountAlias: "acct", observedAt: 1010, records: [
    { alias: "member_a", actorAlias: "actor_m", status: "accepted", twoFactorEnabled: true, rawEventIndexes: [0] },
    { alias: "member_b", actorAlias: "other_actor", status: "pending", twoFactorEnabled: false, rawEventIndexes: [] },
    { alias: "member_c", actorAlias: "actor_m", status: "other", twoFactorEnabled: false, rawEventIndexes: [0] },
  ], scopeIdentity: "matched", captureOffsetSeconds: -10 },
  tokens: { state: "complete", accountAlias: "acct", observedAt: 900, records: [
    { alias: "token_a", actorAlias: "actor_t", status: "disabled", rawEventIndexes: [1] },
    { alias: "token_b", actorAlias: "unused_actor", status: "active", rawEventIndexes: [] },
  ], scopeIdentity: "matched", captureOffsetSeconds: 100 },
  unusedMemberIndexes: [1], unusedTokenIndexes: [1],
  summary: { auditEvents: 4, memberRecords: 3, tokenRecords: 2, presentReferences: 2, notObservedReferences: 1,
    unresolvedReferences: 0, notApplicableEvents: 1, insideWindowEvents: 3, outsideWindowEvents: 1, unknownTimeEvents: 0,
    successfulActions: 2, failedActions: 1, otherActions: 1, unknownActions: 0, memberAliasMatches: 2, tokenAliasMatches: 1,
    referencedMemberRecords: 2, referencedTokenRecords: 1, twoFactorEnabledMembers: 1, twoFactorDisabledMembers: 2,
    unknownTwoFactorMembers: 0, activeTokens: 1, disabledTokens: 1, expiredTokens: 0, otherStatusTokens: 0, unknownStatusTokens: 0 },
  presentReferenceSharePercent: 66.67, referenceComparisonCoverage: 0.75, dataQuality: "complete",
});
const single = (): Input => { const s = base(); s.audit.records = [s.audit.records[1]!]; return s; };
function findings(raw: unknown): Findings {
  const r = assessAccountActorReference(raw, now);
  return r.kind === "validated_candidate" ? r.envelope.findings : r.findings;
}
function scored(raw: unknown = base()) {
  const r = assessAccountActorReference(raw, now);
  if (r.kind !== "validated_candidate") throw Error("Expected determinate references");
  const checked = prepareQualifiedEnvelope(TOOL, r.envelope, AccountActorReferenceFindings);
  if (!checked.ok) throw Error(checked.reason);
  expect(checked.envelope).toEqual(r.envelope);
  return r.envelope;
}
function unscored(raw: unknown) {
  const r = assessAccountActorReference(raw, now);
  if (r.kind !== "not_scored") throw Error("Expected unscored observations");
  expect(AccountActorReferenceFindings.safeParse(r.findings).success).toBe(true);
  return r;
}
const unavailable = () => ({ state: "unavailable" as const, accountAlias: null, observedAt: null, records: [] });

describe(TOOL, () => {
  it("publishes the complete manual oracle with multiple witnesses, raw context and the exact descriptive denominator", () => {
    const e = scored();
    expect(e.findings).toEqual(expected());
    expect(e.decision).toMatchObject({ score: 66.67, confidence: 0.75, counts: expected().summary, verdict: "observed_account_actor_references" });
    expect(e.degraded).toEqual([]);
    expect(e.next_actions).toEqual([]);
    expect(e.impact.affected_resources).toEqual([]);
    expect(e.join.correlations).toEqual([]);
  });

  it("retains the complete manual unscored evidence when audit scope is wrong", () => {
    const s = base(); s.audit.accountAlias = "wrong";
    const f = expected(); f.audit.accountAlias = "wrong"; f.audit.scopeIdentity = "mismatch";
    for (const r of f.audit.records.slice(0, 3)) { r.reference = "unknown"; r.reason = "audit_scope_mismatch"; }
    f.summary.presentReferences = 0; f.summary.notObservedReferences = 0; f.summary.unresolvedReferences = 3;
    f.presentReferenceSharePercent = null; f.referenceComparisonCoverage = 0; f.dataQuality = "partial";
    expect(unscored(s)).toEqual({ kind: "not_scored", reason: "insufficient_evidence", findings: f });
  });

  const reasons: Array<[Findings["audit"]["records"][number]["reason"], (s: Input) => void]> = [
    ["other_actor_kind", s => { s.audit.records[0]!.actorKind = "other"; s.audit.accountAlias = "wrong"; s.members = unavailable(); }],
    ["audit_scope_mismatch", s => { s.audit.accountAlias = "wrong"; s.audit.records[0]!.actorKind = "unknown"; }],
    ["audit_scope_unknown", s => { s.audit.accountAlias = null; s.audit.records[0]!.actorKind = "unknown"; }],
    ["actor_kind_unknown", s => { s.audit.records[0]!.actorKind = "unknown"; s.members = unavailable(); }],
    ["inventory_unavailable", s => { s.members = unavailable(); s.audit.records[0]!.actorAlias = null; }],
    ["inventory_scope_mismatch", s => { s.members.accountAlias = "wrong"; s.audit.records[0]!.actorAlias = null; }],
    ["inventory_scope_unknown", s => { s.members.accountAlias = null; s.audit.records[0]!.actorAlias = null; }],
    ["actor_alias_unknown", s => { s.audit.records[0]!.actorAlias = null; }],
    ["matching_actor_alias", s => { s.members.state = "partial"; s.members.records[2]!.actorAlias = null; }],
    ["inventory_actor_alias_unknown", s => { s.audit.records[0]!.actorAlias = "missing"; s.members.records[0]!.actorAlias = null; s.members.state = "partial"; }],
    ["inventory_partial", s => { s.audit.records[0]!.actorAlias = "missing"; s.members.state = "partial"; }],
    ["complete_inventory_no_match", s => { s.audit.records[0]!.actorAlias = "missing"; }],
  ];
  it.each(reasons)("uses exact reason precedence: %s", (reason, change) => {
    const s = single(); change(s); const f = findings(s);
    const reference = reason === "other_actor_kind" ? "not_applicable" : reason === "matching_actor_alias" ? "present"
      : reason === "complete_inventory_no_match" ? "not_observed" : "unknown";
    expect(f.audit.records[0]).toMatchObject({ reason, reference });
    expect(f.referenceComparisonCoverage).toBe(reference === "present" || reference === "not_observed" ? 1 : 0);
  });

  it("keeps raw alias equality within the explicitly selected namespace", () => {
    const s = single(); s.tokens.records[0]!.actorAlias = "actor_m";
    const member = scored(s).findings;
    expect(member.audit.records[0]).toMatchObject({ rawMemberIndexes: [0, 2], rawTokenIndexes: [] });
    expect(member.tokens.records.every(r => r.rawEventIndexes.length === 0)).toBe(true);
    s.audit.records[0]!.actorKind = "token";
    const token = scored(s).findings;
    expect(token.audit.records[0]).toMatchObject({ rawMemberIndexes: [], rawTokenIndexes: [1] });
    expect(token.members.records.every(r => r.rawEventIndexes.length === 0)).toBe(true);
    expect(token.tokens.records[1]!.rawEventIndexes).toEqual([0]);
  });

  it("preserves multiple token witnesses instead of selecting a unique actor", () => {
    const s = single(); s.audit.records[0]!.actorKind = "token"; s.audit.records[0]!.actorAlias = "actor_t";
    s.tokens.records[0]!.actorAlias = "actor_t";
    const f = scored(s).findings;
    expect(f.audit.records[0]!.rawTokenIndexes).toEqual([0, 1]);
    expect(f.tokens.records.map(r => r.rawEventIndexes)).toEqual([[0], [0]]);
    expect(f.summary).toMatchObject({ presentReferences: 1, tokenAliasMatches: 2, referencedTokenRecords: 2 });
  });

  it("uses literal case-sensitive actor aliases and does not fall back to record aliases or prefixes", () => {
    const s = single(); s.audit.records[0]!.actorAlias = "ACTOR_M";
    expect(scored(s).decision.score).toBe(0);
    s.audit.records[0]!.actorAlias = "member_a";
    expect(scored(s).decision.score).toBe(0);
    s.audit.records[0]!.actorAlias = "actor";
    expect(scored(s).decision.score).toBe(0);
  });

  it("keeps an empty complete inventory negative and an empty partial inventory unresolved", () => {
    const s = single(); s.members.records = [];
    expect(scored(s).findings).toMatchObject({ presentReferenceSharePercent: 0, referenceComparisonCoverage: 1,
      summary: { presentReferences: 0, notObservedReferences: 1 } });
    s.members.state = "partial";
    expect(unscored(s).findings.audit.records[0]!.reason).toBe("inventory_partial");
    s.members.state = "complete"; s.audit.records[0]!.actorAlias = null;
    expect(unscored(s).findings.audit.records[0]!.reason).toBe("actor_alias_unknown");
  });

  it("does not reinterpret an unknown actor as a member even if the alias matches", () => {
    const s = single(); s.audit.records[0]!.actorKind = "unknown";
    expect(unscored(s).findings).toMatchObject({ referenceComparisonCoverage: 0, dataQuality: "partial",
      summary: { unresolvedReferences: 1, memberAliasMatches: 0, referencedMemberRecords: 0 } });
  });

  it("preserves raw wrong-inventory-scope witnesses while the primary reference remains unknown", () => {
    const s = single(); s.members.accountAlias = "other_account";
    const f = unscored(s).findings;
    expect(f.audit.records[0]).toMatchObject({ rawMemberIndexes: [0, 2], reference: "unknown", reason: "inventory_scope_mismatch" });
    expect(f.members.records.map(r => r.rawEventIndexes)).toEqual([[0], [], [0]]);
    expect(f.summary.memberAliasMatches).toBe(2);
  });

  it("keeps closed-window membership and signed chronology separate from references", () => {
    const s = single(); s.windowStart = 900; s.windowEnd = 900;
    expect(scored(s).findings.audit.records[0]).toMatchObject({ windowMembership: "inside", reference: "present", captureOffsetSeconds: 100 });
    s.audit.records[0]!.occurredAt = 1100;
    expect(scored(s).findings.audit.records[0]).toMatchObject({ windowMembership: "outside", reference: "present", captureOffsetSeconds: -100 });
    s.audit.records[0]!.occurredAt = null;
    const e = scored(s);
    expect(e.findings.audit.records[0]).toMatchObject({ windowMembership: "unknown", reference: "present", captureOffsetSeconds: null });
    expect(e.decision).toMatchObject({ confidence: 1, score: 100, verdict: "partial_account_actor_references" });
    expect(e.degraded[0]!.confidence_penalty).toBe(0);
  });

  it("does not filter references by action result, member status, token status or 2FA configuration", () => {
    const s = base(); for (const r of s.audit.records) r.actionResult = "failure";
    for (const r of s.members.records) { r.twoFactorEnabled = false; r.status = "pending"; }
    for (const r of s.tokens.records) r.status = "expired";
    const e = scored(s);
    expect(e.decision).toMatchObject({ score: 66.67, confidence: 0.75 });
    expect(e.findings.summary).toMatchObject({ failedActions: 4, twoFactorDisabledMembers: 3, expiredTokens: 2 });
    expect(e.findings.audit.records.map(r => r.reference)).toEqual(["present", "present", "not_observed", "not_applicable"]);
  });

  it("retains unknown action and independent inventory metadata without inventing false values", () => {
    const s = single(); s.audit.records[0]!.actionAlias = null; s.audit.records[0]!.actionResult = "unknown";
    s.members.records[0]!.twoFactorEnabled = null; s.members.records[0]!.status = "unknown";
    s.tokens.records[0]!.status = "unknown";
    const e = scored(s);
    expect(e.findings.summary).toMatchObject({ unknownActions: 1, unknownTwoFactorMembers: 1, twoFactorDisabledMembers: 1, unknownStatusTokens: 1 });
    expect(e.decision).toMatchObject({ score: 100, confidence: 1 });
    expect(e.join.sources.map(r => r.status)).toEqual(["degraded", "degraded", "degraded"]);
  });

  it("degrades unused inventory context while preserving full comparison coverage", () => {
    const s = single(); s.tokens.state = "partial";
    const e = scored(s);
    expect(e.decision).toMatchObject({ score: 100, confidence: 1, verdict: "partial_account_actor_references" });
    expect(e.findings.summary.tokenAliasMatches).toBe(0);
    expect(e.join.sources[2]!.status).toBe("degraded");
    expect(e.degraded[0]!.confidence_penalty).toBe(0);
  });

  it("distinguishes empty comparison coverage, non-applicable rows and entirely unavailable observations", () => {
    const empty = base(); empty.audit.records = [];
    expect(unscored(empty).findings).toMatchObject({ referenceComparisonCoverage: null, dataQuality: "complete" });
    const other = single(); other.audit.records[0]!.actorKind = "other"; other.audit.records[0]!.actorAlias = null;
    expect(unscored(other).findings).toMatchObject({ referenceComparisonCoverage: 0, dataQuality: "complete",
      summary: { unresolvedReferences: 0, notApplicableEvents: 1 } });
    const all = base(); all.audit = unavailable(); all.members = unavailable(); all.tokens = unavailable();
    expect(unscored(all).findings).toMatchObject({ referenceComparisonCoverage: null, dataQuality: "unavailable",
      unusedMemberIndexes: [], unusedTokenIndexes: [], summary: { auditEvents: 0, memberRecords: 0, tokenRecords: 0 } });
  });

  it("uses all supplied audit rows as the unrounded coverage denominator", () => {
    const s = single(); s.audit.records.push({ ...s.audit.records[0]!, alias: "another", actorKind: "unknown" });
    s.audit.records.push({ ...s.audit.records[0]!, alias: "system", actorKind: "other" });
    expect(scored(s).decision).toMatchObject({ score: 100, confidence: 1 / 3 });
  });

  it("canonicalizes input permutations without mutating caller observations", () => {
    const s = base(); s.audit.records.reverse(); s.members.records.reverse(); s.tokens.records.reverse();
    const before = structuredClone(s);
    expect(scored(s).findings).toEqual(expected());
    expect(s).toEqual(before);
    const reordered = JSON.parse(JSON.stringify(expected()), (_key, value: unknown) => {
      if (value && typeof value === "object" && !Array.isArray(value)) return Object.fromEntries(Object.entries(value).reverse());
      return value;
    });
    expect(AccountActorReferenceFindings.parse(reordered)).toEqual(expected());
  });

  it("rejects duplicate observation keys but permits repeated actor aliases and keys in other collections", () => {
    for (const key of ["audit", "members", "tokens"] as const) {
      const s = base(); const source = s[key]; source.records.push(structuredClone(source.records[0]!) as never);
      expect(AccountActorReferenceInput.safeParse(s).success).toBe(false);
    }
    const s = single(); s.members.records[0]!.alias = s.audit.records[0]!.alias;
    expect(AccountActorReferenceInput.safeParse(s).success).toBe(true);
  });

  it("rejects unavailable sources that still assert scope, timestamps or observations", () => {
    for (const key of ["audit", "members", "tokens"] as const) {
      const rows = base(); rows[key].state = "unavailable";
      const identity = base(); identity[key] = { ...unavailable(), accountAlias: "acct" };
      const time = base(); time[key] = { ...unavailable(), observedAt: 1 };
      for (const s of [rows, identity, time]) expect(AccountActorReferenceInput.safeParse(s).success).toBe(false);
    }
  });

  it("rejects limits, non-alias values, coercion, reversed windows and invalid timestamps", () => {
    const invalid: unknown[] = [];
    for (const key of ["audit", "members", "tokens"] as const) {
      const s = base(); s[key].records = Array.from({ length: 9 }, (_, i) => ({ ...s[key].records[0]!, alias: `row_${i}` })) as never; invalid.push(s);
    }
    const long = single(); long.scopeAlias = "x".repeat(49); invalid.push(long);
    const rawEmail = single(); rawEmail.audit.records[0]!.actorAlias = "name@example.invalid"; invalid.push(rawEmail);
    const reversed = single(); reversed.windowStart = 1001; invalid.push(reversed);
    for (const value of [0, -1, 1.5, 4_102_444_801, NaN, Infinity]) { const s = single(); s.capturedAt = value; invalid.push(s); }
    invalid.push({ ...single(), capturedAt: "1000" }, { ...single(), tokenValue: "unsupported_secret_field" });
    const nested = single(); Object.assign(nested.tokens.records[0]!, { raw: "unsupported_payload" }); invalid.push(nested);
    for (const s of invalid) expect(AccountActorReferenceInput.safeParse(s).success).toBe(false);
  });

  it("recomputes all derived witnesses, identities, classifications, time context and counts", () => {
    const mutations: Array<(f: Findings) => void> = [
      f => { f.audit.scopeIdentity = "mismatch"; }, f => { f.members.captureOffsetSeconds = 10; },
      f => { f.tokens.scopeIdentity = "unknown"; }, f => { f.audit.records.reverse(); }, f => { f.members.records.reverse(); },
      f => { f.audit.records[0]!.rawMemberIndexes.reverse(); }, f => { f.audit.records[0]!.rawMemberIndexes.pop(); },
      f => { f.audit.records[0]!.rawTokenIndexes = [0]; }, f => { f.audit.records[1]!.rawTokenIndexes = [1]; },
      f => { f.audit.records[0]!.reason = "complete_inventory_no_match"; }, f => { f.audit.records[0]!.reference = "unknown"; },
      f => { f.audit.records[2]!.captureOffsetSeconds = 1; }, f => { f.audit.records[2]!.windowMembership = "inside"; },
      f => { f.members.records[0]!.rawEventIndexes = [1]; }, f => { f.tokens.records[0]!.rawEventIndexes = []; },
      f => { f.unusedMemberIndexes = []; }, f => { f.unusedTokenIndexes = [0]; },
      f => { f.summary.memberAliasMatches = 1; }, f => { f.summary.twoFactorDisabledMembers = 1; },
      f => { f.summary.outsideWindowEvents = 0; }, f => { f.summary.disabledTokens = 0; },
      f => { f.summary.notApplicableEvents = 0; }, f => { f.summary.referencedMemberRecords = 1; },
      f => { f.presentReferenceSharePercent = 66.66; }, f => { f.referenceComparisonCoverage = 1; },
      f => { f.dataQuality = "partial"; }, f => { f.members.records.pop(); },
      f => { f.audit.records[0]!.actorAlias = "different"; }, f => { f.audit.records[0]!.occurredAt = null; },
    ];
    for (const change of mutations) { const f = expected(); change(f); expect(AccountActorReferenceFindings.safeParse(f).success).toBe(false); }
    expect(AccountActorReferenceFindings.safeParse({ ...expected(), inventedCompromise: true }).success).toBe(false);
  });

  it("bounds dense, degraded, sparse, mixed and unscored complete observations without trimming", () => {
    const id = (p: string, i: number) => `${p}_${i}`.padEnd(48, "x");
    const acct = id("account", 0), actor = id("actor", 0);
    const dense: Input = {
      scopeAlias: id("scope", 0), accountAlias: acct, capturedAt: 4_102_444_800, basis: "supplied_account_actor_references", windowStart: 1, windowEnd: 4_102_444_800,
      audit: { state: "complete", accountAlias: acct, observedAt: 1, records: Array.from({ length: 8 }, (_, i) => ({
        alias: id("event", i), actorKind: "member", actorAlias: actor, occurredAt: 1, actionAlias: id("action", i), actionResult: "success",
      })) },
      members: { state: "complete", accountAlias: acct, observedAt: 1, records: Array.from({ length: 8 }, (_, i) => ({
        alias: id("member", i), actorAlias: actor, status: "accepted", twoFactorEnabled: true,
      })) },
      tokens: { state: "complete", accountAlias: acct, observedAt: 1, records: Array.from({ length: 8 }, (_, i) => ({
        alias: id("token", i), actorAlias: actor, status: "active",
      })) },
    };
    const d = scored(dense);
    expect(d.findings.summary).toMatchObject({ auditEvents: 8, memberRecords: 8, tokenRecords: 8, memberAliasMatches: 64, tokenAliasMatches: 0, presentReferences: 8 });
    expect(d.findings.members.records.map(r => r.rawEventIndexes)).toEqual(Array.from({ length: 8 }, () => [0, 1, 2, 3, 4, 5, 6, 7]));
    const degraded = structuredClone(dense); degraded.audit.state = "partial"; degraded.members.state = "partial"; degraded.tokens.state = "partial";
    const dg = scored(degraded);
    const sparse = structuredClone(dense); for (const r of sparse.members.records) r.actorAlias = id("different", 0);
    const sp = scored(sparse); expect(sp.decision).toMatchObject({ score: 0, confidence: 1 });
    const mixed = structuredClone(dense); mixed.members.records[7]!.actorAlias = null;
    mixed.audit.records[2]!.actorKind = "token"; mixed.audit.records[3]!.actorKind = "token";
    mixed.audit.records[4]!.actorAlias = id("missing", 0); mixed.audit.records[5]!.actorAlias = id("missing", 0);
    mixed.audit.records[6]!.actorKind = "unknown"; mixed.audit.records[7]!.actorKind = "other";
    const mx = scored(mixed);
    expect(mx.findings).toMatchObject({ referenceComparisonCoverage: 0.5, summary: { presentReferences: 4, unresolvedReferences: 3, notApplicableEvents: 1, memberAliasMatches: 14, tokenAliasMatches: 16 } });
    const unknown = structuredClone(dense); unknown.audit.accountAlias = id("wrong_account", 0);
    const u = unscored(unknown); expect(u.findings.summary).toMatchObject({ memberAliasMatches: 64, unresolvedReferences: 8 });
    const outer = { protocol: "hugr/unscored/1", tool: TOOL, error: "insufficient_evidence", findings: u.findings };
    const measurement = { tool: TOOL, audits: 8, members: 8, tokens: 8, memberPairDomain: 64, tokenPairDomain: 64, aliasLength: 48,
      inputBytes: bytes(dense), denseBytes: bytes(d), degradedDenseBytes: bytes(dg), sparseBytes: bytes(sp), mixedBytes: bytes(mx), unscoredBytes: bytes(outer),
      providerCalls: 0, providerCallBasis: "source_review_only" };
    for (const key of ["denseBytes", "degradedDenseBytes", "sparseBytes", "mixedBytes", "unscoredBytes"] as const) expect(measurement[key]).toBeLessThanOrEqual(20_000);
    console.log("HUGR_ACCOUNT_ACTOR_REFERENCE_BOUND", JSON.stringify(measurement));
  });
});
