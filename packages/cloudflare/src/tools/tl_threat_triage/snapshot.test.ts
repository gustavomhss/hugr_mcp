import { describe, expect, it } from "vitest";
import type { z } from "zod";
import { prepareQualifiedEnvelope } from "@hugr-datadog/shared/protocol";
import { TOOL, EmailUrlVerdictInput, EmailUrlVerdictFindings, assessEmailUrlVerdict } from "./snapshot.js";

type Input = z.infer<typeof EmailUrlVerdictInput>;
type Findings = z.infer<typeof EmailUrlVerdictFindings>;
type Lookup = Input["scans"]["lookups"][number];
const now = () => new Date("2026-01-01T00:00:00Z");
const bytes = (x: unknown) => Buffer.byteLength(JSON.stringify(x), "utf8");
const found = (url = "alpha", malicious = true, account = "acct", scannedAt = 950): Lookup => ({
  requestedAccountAlias: account, requestedUrlAlias: url, outcome: "found", returnedAccountAlias: account,
  returnedUrlAlias: url, scanAlias: `scan_${url}`, hasVerdicts: true, malicious, scannedAt,
});
const absent = (url = "alpha", outcome: "confirmed_absent" | "unknown" = "confirmed_absent"): Lookup => ({
  requestedAccountAlias: "acct", requestedUrlAlias: url, outcome, returnedAccountAlias: null, returnedUrlAlias: null,
  scanAlias: null, hasVerdicts: null, malicious: null, scannedAt: null,
});
const missingMessage = (outcome: "confirmed_absent" | "unknown"): Input["message"] => ({
  outcome, returnedAccountAlias: null, returnedMessageAlias: null, sentAt: null, disposition: "UNKNOWN",
});
const single = (): Input => ({
  scopeAlias: "scope", accountAlias: "acct", messageAlias: "message", capturedAt: 1000, basis: "supplied_email_url_scan_observations",
  message: { outcome: "found", returnedAccountAlias: "acct", returnedMessageAlias: "message", sentAt: 900, disposition: "SPAM" },
  detections: { state: "complete", accountAlias: "acct", messageAlias: "message", records: [
    { alias: "a_finding", urlAlias: "alpha", verdict: "NONE", categoryAlias: "category" },
  ] },
  scans: { state: "complete", lookups: [found()] },
});
const base = (): Input => ({
  ...single(),
  detections: { state: "complete", accountAlias: "acct", messageAlias: "message", records: [
    { alias: "d_repeat", urlAlias: "alpha", verdict: "MALICIOUS-BEC", categoryAlias: "category" },
    { alias: "b_finding", urlAlias: "beta", verdict: "MALICIOUS", categoryAlias: "category" },
    { alias: "e_unknown", urlAlias: null, verdict: "UNKNOWN", categoryAlias: null },
    { alias: "c_absent", urlAlias: "gamma", verdict: "SUSPICIOUS", categoryAlias: "category" },
    { alias: "a_finding", urlAlias: "alpha", verdict: "NONE", categoryAlias: "category" },
  ] },
  scans: { state: "complete", lookups: [
    found("alpha", false, "other_acct", 1200), { ...found("unused", true, "acct", 1100), hasVerdicts: false },
    found("beta", false, "acct", 800), absent("gamma"), found(),
  ] },
});
// The whole expected findings record is authored without invoking the analyzer.
const expected = (): Findings => ({
  scopeAlias: "scope", accountAlias: "acct", messageAlias: "message", capturedAt: 1000, basis: "supplied_email_url_scan_observations",
  message: { outcome: "found", returnedAccountAlias: "acct", returnedMessageAlias: "message", sentAt: 900, disposition: "SPAM",
    accountIdentity: "matched", messageIdentity: "matched", sentAgeSeconds: 100 },
  detections: { state: "complete", accountAlias: "acct", messageAlias: "message", records: [
    { alias: "a_finding", urlAlias: "alpha", verdict: "NONE", categoryAlias: "category", lookupIndex: 0,
      referenceStatus: "matched", referenceReason: "identity_matched", verdictStatus: "malicious", verdictReason: "reported_true", scanOffsetFromMessageSeconds: 50 },
    { alias: "b_finding", urlAlias: "beta", verdict: "MALICIOUS", categoryAlias: "category", lookupIndex: 1,
      referenceStatus: "matched", referenceReason: "identity_matched", verdictStatus: "not_malicious", verdictReason: "reported_false", scanOffsetFromMessageSeconds: -100 },
    { alias: "c_absent", urlAlias: "gamma", verdict: "SUSPICIOUS", categoryAlias: "category", lookupIndex: 2,
      referenceStatus: "confirmed_absent", referenceReason: "lookup_confirmed_absent", verdictStatus: "unknown", verdictReason: "lookup_absent", scanOffsetFromMessageSeconds: null },
    { alias: "d_repeat", urlAlias: "alpha", verdict: "MALICIOUS-BEC", categoryAlias: "category", lookupIndex: 0,
      referenceStatus: "matched", referenceReason: "identity_matched", verdictStatus: "malicious", verdictReason: "reported_true", scanOffsetFromMessageSeconds: 50 },
    { alias: "e_unknown", urlAlias: null, verdict: "UNKNOWN", categoryAlias: null, lookupIndex: null,
      referenceStatus: "unknown", referenceReason: "url_reference_unknown", verdictStatus: "unknown", verdictReason: "reference_unresolved", scanOffsetFromMessageSeconds: null },
  ], accountIdentity: "matched", messageIdentity: "matched" },
  scans: { state: "complete", lookups: [
    { ...found(), returnedAccountIdentity: "matched", returnedUrlIdentity: "matched", scannedAgeSeconds: 50, referencedBy: [0, 3] },
    { ...found("beta", false, "acct", 800), returnedAccountIdentity: "matched", returnedUrlIdentity: "matched", scannedAgeSeconds: 200, referencedBy: [1] },
    { ...absent("gamma"), returnedAccountIdentity: "not_returned", returnedUrlIdentity: "not_returned", scannedAgeSeconds: null, referencedBy: [2] },
    { ...found("unused", true, "acct", 1100), hasVerdicts: false, returnedAccountIdentity: "matched", returnedUrlIdentity: "matched", scannedAgeSeconds: -100, referencedBy: [] },
    { ...found("alpha", false, "other_acct", 1200), returnedAccountIdentity: "matched", returnedUrlIdentity: "matched", scannedAgeSeconds: -200, referencedBy: [] },
  ] },
  unusedLookupIndexes: [3, 4],
  summary: { detectionRows: 5, referencedUrlRows: 4, matchedReferences: 3, absentReferences: 1, unresolvedReferences: 1,
    maliciousVerdicts: 2, nonMaliciousVerdicts: 1, unavailableVerdicts: 0, unknownVerdicts: 2,
    lookups: 5, usedLookups: 3, unusedLookups: 2, foundLookups: 4, absentLookups: 1, unknownOutcomeLookups: 0,
    rawHasVerdictsTrue: 3, rawHasVerdictsFalse: 1, rawMaliciousTrue: 2, rawMaliciousFalse: 2, emailMaliciousFindingRows: 2 },
  maliciousVerdictSharePercent: 66.67, referenceResolutionCoverage: 0.8, verdictCoverage: 0.6, dataQuality: "partial",
});
function findings(input: unknown): Findings {
  const r = assessEmailUrlVerdict(input, now);
  return r.kind === "validated_candidate" ? r.envelope.findings : r.findings;
}
function scored(input: unknown = single()) {
  const r = assessEmailUrlVerdict(input, now);
  if (r.kind !== "validated_candidate") throw Error("Expected comparable supplied scan verdict");
  const p = prepareQualifiedEnvelope(TOOL, r.envelope, EmailUrlVerdictFindings);
  if (!p.ok) throw Error(p.reason);
  expect(p.envelope).toEqual(r.envelope);
  return r.envelope;
}
function unscored(input: unknown) {
  const r = assessEmailUrlVerdict(input, now);
  if (r.kind !== "not_scored") throw Error("Expected complete unscored observations");
  expect(EmailUrlVerdictFindings.safeParse(r.findings).success).toBe(true);
  return r.findings;
}

describe(TOOL, () => {
  it("matches complete handwritten findings with independent references, verdicts and chronology", () => {
    const e = scored(base());
    expect(e.findings).toEqual(expected());
    expect(e.decision).toMatchObject({ score: 66.67, confidence: 0.6, counts: expected().summary, verdict: "partial_email_url_verdict_observations" });
  });
  it("uses non-mutating shared envelope defaults and separate source statuses", () => {
    const e = scored();
    expect(e.decision).toMatchObject({ score: 100, confidence: 1, verdict: "observed_email_url_verdict_observations" });
    expect(e.onset).toMatchObject({ detected: false, first_breach_at: null, ongoing: false });
    expect(e.memory).toMatchObject({ store: "disabled", persisted: false });
    expect(e.impact).toMatchObject({ affected_resources: [], affected_count: 0, estimated_cost_usd: null });
    expect(e.next_actions).toEqual([]); expect(e.degraded).toEqual([]);
    expect(e.join.sources.map(r => r.status)).toEqual(["ok", "ok", "ok"]);
  });
  const branches: Array<{ name: string; change: (s: Input) => void; status: string; reason: string }> = [
    { name: "unknown message", change: s => { s.message = missingMessage("unknown"); }, status: "unknown", reason: "message_outcome_unknown" },
    { name: "absent message", change: s => { s.message = missingMessage("confirmed_absent"); }, status: "unknown", reason: "message_confirmed_absent" },
    { name: "wrong returned message account", change: s => { s.message.returnedAccountAlias = "wrong"; s.message.returnedMessageAlias = null; }, status: "unknown", reason: "message_account_mismatch" },
    { name: "wrong returned message identity", change: s => { s.message.returnedAccountAlias = null; s.message.returnedMessageAlias = "wrong"; }, status: "unknown", reason: "message_identity_mismatch" },
    { name: "wrong detection account before unknown message account", change: s => { s.message.returnedAccountAlias = null; s.detections.accountAlias = "wrong"; }, status: "unknown", reason: "detection_account_mismatch" },
    { name: "wrong detection message before unknown message account", change: s => { s.message.returnedAccountAlias = null; s.detections.messageAlias = "wrong"; }, status: "unknown", reason: "detection_message_mismatch" },
    { name: "unknown message account", change: s => { s.message.returnedAccountAlias = null; }, status: "unknown", reason: "message_account_unknown" },
    { name: "unknown message identity", change: s => { s.message.returnedMessageAlias = null; }, status: "unknown", reason: "message_identity_unknown" },
    { name: "unknown detection account", change: s => { s.detections.accountAlias = null; }, status: "unknown", reason: "detection_account_unknown" },
    { name: "unknown detection message", change: s => { s.detections.messageAlias = null; }, status: "unknown", reason: "detection_message_unknown" },
    { name: "unknown URL reference", change: s => { s.detections.records[0]!.urlAlias = null; }, status: "unknown", reason: "url_reference_unknown" },
    { name: "no requested lookup", change: s => { s.scans.lookups = []; }, status: "unknown", reason: "lookup_not_supplied" },
    { name: "unknown lookup outcome", change: s => { s.scans.lookups = [absent("alpha", "unknown")]; }, status: "unknown", reason: "lookup_outcome_unknown" },
    { name: "explicit scan absence", change: s => { s.scans.lookups = [absent()]; }, status: "confirmed_absent", reason: "lookup_confirmed_absent" },
    { name: "wrong scan account", change: s => { s.scans.lookups[0]!.returnedAccountAlias = "wrong"; s.scans.lookups[0]!.returnedUrlAlias = null; }, status: "unknown", reason: "scan_account_mismatch" },
    { name: "wrong scan URL before unknown account", change: s => { s.scans.lookups[0]!.returnedAccountAlias = null; s.scans.lookups[0]!.returnedUrlAlias = "wrong"; }, status: "unknown", reason: "scan_url_mismatch" },
    { name: "unknown scan account", change: s => { s.scans.lookups[0]!.returnedAccountAlias = null; }, status: "unknown", reason: "scan_account_unknown" },
    { name: "unknown scan URL", change: s => { s.scans.lookups[0]!.returnedUrlAlias = null; }, status: "unknown", reason: "scan_url_unknown" },
    { name: "matched literal identity", change: () => {}, status: "matched", reason: "identity_matched" },
  ];
  it.each(branches)("honors reference precedence: $name", ({ change, status, reason }) => {
    const s = single(); change(s);
    expect(findings(s).detections.records[0]).toMatchObject({ referenceStatus: status, referenceReason: reason });
  });
  const flagCases: Array<{ has: boolean | null; malicious: boolean | null; status: string; reason: string; quality: string }> = [
    { has: true, malicious: true, status: "malicious", reason: "reported_true", quality: "complete" },
    { has: true, malicious: false, status: "not_malicious", reason: "reported_false", quality: "complete" },
    { has: true, malicious: null, status: "unknown", reason: "malicious_flag_unknown", quality: "partial" },
    { has: false, malicious: true, status: "unavailable", reason: "scan_has_no_verdicts", quality: "partial" },
    { has: false, malicious: false, status: "unavailable", reason: "scan_has_no_verdicts", quality: "complete" },
    { has: false, malicious: null, status: "unavailable", reason: "scan_has_no_verdicts", quality: "complete" },
    { has: null, malicious: true, status: "unknown", reason: "verdict_availability_unknown", quality: "partial" },
    { has: null, malicious: false, status: "unknown", reason: "verdict_availability_unknown", quality: "partial" },
    { has: null, malicious: null, status: "unknown", reason: "verdict_availability_unknown", quality: "partial" },
  ];
  it.each(flagCases)("keeps hasVerdicts=$has and malicious=$malicious independent from identity", ({ has, malicious, status, reason, quality }) => {
    const s = single(); s.scans.lookups[0]!.hasVerdicts = has; s.scans.lookups[0]!.malicious = malicious;
    const f = findings(s);
    expect(f.detections.records[0]).toMatchObject({ referenceStatus: "matched", referenceReason: "identity_matched", verdictStatus: status, verdictReason: reason });
    expect(f.scans.lookups[0]).toMatchObject({ hasVerdicts: has, malicious }); expect(f.dataQuality).toBe(quality);
    expect(f.referenceResolutionCoverage).toBe(1);
    if (has === true && malicious !== null) expect(scored(s).decision.score).toBe(malicious ? 100 : 0);
    else expect(unscored(s).verdictCoverage).toBe(0);
  });
  it("treats complete collection omission as unknown rather than confirmed absence", () => {
    const s = single(); s.scans.lookups = [];
    expect(unscored(s)).toMatchObject({ referenceResolutionCoverage: 0, verdictCoverage: 0, dataQuality: "partial", summary: { absentReferences: 0, unresolvedReferences: 1 } });
    s.scans.lookups = [absent()];
    expect(unscored(s)).toMatchObject({ referenceResolutionCoverage: 1, verdictCoverage: 0, dataQuality: "complete", summary: { absentReferences: 1, unresolvedReferences: 0 } });
  });
  it("does not confuse absent scan selection with absent message", () => {
    const s = single(); s.scans.lookups = [absent()]; s.message = missingMessage("confirmed_absent");
    expect(unscored(s).detections.records[0]).toMatchObject({ lookupIndex: 0, referenceStatus: "unknown", referenceReason: "message_confirmed_absent",
      verdictStatus: "unknown", verdictReason: "reference_unresolved" });
  });
  it("selects the requested account tuple rather than a returned lookalike", () => {
    const s = single(); s.scans.lookups = [{ ...found("alpha", true, "other_acct"), returnedAccountAlias: "acct" }];
    const f = unscored(s);
    expect(f.detections.records[0]).toMatchObject({ lookupIndex: null, referenceReason: "lookup_not_supplied" });
    expect(f.unusedLookupIndexes).toEqual([0]);
    expect(f.scans.lookups[0]!.returnedAccountIdentity).toBe("mismatch");
  });
  it("retains references and both time directions when scope prevents a verdict", () => {
    const s = base(); s.detections.messageAlias = "other_message";
    const f = unscored(s);
    expect(f.scans).toEqual(expected().scans);
    expect(f.detections.records.map(r => [r.lookupIndex, r.scanOffsetFromMessageSeconds])).toEqual([[0, 50], [1, -100], [2, null], [0, 50], [null, null]]);
    expect(f.summary).toMatchObject({ unresolvedReferences: 5, maliciousVerdicts: 0, rawMaliciousTrue: 2, rawMaliciousFalse: 2 });
  });
  it("keeps message and finding labels independent of scan flags", () => {
    const s = single(); s.message.disposition = "MALICIOUS"; s.detections.records[0]!.verdict = "MALICIOUS-BEC"; s.scans.lookups[0]!.malicious = false;
    const f = scored(s).findings;
    expect(f.maliciousVerdictSharePercent).toBe(0);
    expect(f.summary).toMatchObject({ emailMaliciousFindingRows: 1, nonMaliciousVerdicts: 1 });
    s.message.disposition = "NONE"; s.detections.records[0]!.verdict = "NONE"; s.scans.lookups[0]!.malicious = true;
    expect(scored(s).findings).toMatchObject({ maliciousVerdictSharePercent: 100, summary: { emailMaliciousFindingRows: 0 } });
  });
  it("uses finding rows as score units while retaining duplicate URL references", () => {
    const f = findings(base());
    expect(f.summary).toMatchObject({ matchedReferences: 3, usedLookups: 3, maliciousVerdicts: 2, nonMaliciousVerdicts: 1 });
    expect(f.scans.lookups[0]!.referencedBy).toEqual([0, 3]);
    expect(f.maliciousVerdictSharePercent).toBe(66.67);
  });
  it("retains matched references when scan alias or time metadata is unknown", () => {
    const s = single(); s.scans.lookups[0]!.scanAlias = null; s.scans.lookups[0]!.scannedAt = null;
    const e = scored(s);
    expect(e.findings).toMatchObject({ dataQuality: "partial", verdictCoverage: 1, referenceResolutionCoverage: 1 });
    expect(e.findings.detections.records[0]).toMatchObject({ referenceStatus: "matched", verdictStatus: "malicious", scanOffsetFromMessageSeconds: null });
    expect(e.join.sources.map(r => r.status)).toEqual(["ok", "ok", "degraded"]);
  });
  it("retains partial positive and false observations without implying collection completeness", () => {
    const s = single(); s.detections.state = "partial"; s.scans.state = "partial"; s.scans.lookups[0]!.malicious = false;
    expect(scored(s).findings).toMatchObject({ maliciousVerdictSharePercent: 0, verdictCoverage: 1, dataQuality: "partial" });
  });
  it("preserves unused and mismatched lookup flags in independent raw counts", () => {
    const s = single(); s.scans.lookups.push({ ...found("unused", false), returnedUrlAlias: "different", hasVerdicts: false });
    const f = scored(s).findings;
    expect(f.summary).toMatchObject({ maliciousVerdicts: 1, rawMaliciousTrue: 1, rawMaliciousFalse: 1, rawHasVerdictsTrue: 1, rawHasVerdictsFalse: 1, unusedLookups: 1 });
    expect(f.scans.lookups[1]!.returnedUrlIdentity).toBe("mismatch"); expect(f.dataQuality).toBe("partial");
  });
  it("treats an unused unknown lookup as an explicit contextual gap", () => {
    const s = single(); s.scans.lookups.push(absent("unused", "unknown"));
    const e = scored(s);
    expect(e.findings).toMatchObject({ verdictCoverage: 1, dataQuality: "partial", summary: { unknownOutcomeLookups: 1, unusedLookups: 1 } });
  });
  it("preserves future timestamps and scans preceding message time without gating verdicts", () => {
    const s = single(); s.message.sentAt = 1300; s.scans.lookups[0]!.scannedAt = 1100;
    const f = scored(s).findings;
    expect(f).toMatchObject({ dataQuality: "complete", message: { sentAgeSeconds: -300 } });
    expect(f.scans.lookups[0]!.scannedAgeSeconds).toBe(-100);
    expect(f.detections.records[0]!.scanOffsetFromMessageSeconds).toBe(-200);
  });
  it("retains unknown label context without replacing a known scan flag", () => {
    const s = single(); s.message.disposition = "UNKNOWN"; s.detections.records[0]!.verdict = "UNKNOWN";
    const e = scored(s); expect(e.decision.score).toBe(100); expect(e.decision.confidence).toBe(1); expect(e.findings.dataQuality).toBe("partial");
    s.message.disposition = "OTHER"; s.detections.records[0]!.verdict = "OTHER";
    expect(scored(s).findings.dataQuality).toBe("complete");
  });
  it("keeps complete empty evidence distinct from wholly unavailable sources", () => {
    const s = single(); s.detections.records = []; s.scans.lookups = [];
    expect(unscored(s)).toMatchObject({ maliciousVerdictSharePercent: null, referenceResolutionCoverage: null, verdictCoverage: null, dataQuality: "complete" });
    s.message = missingMessage("unknown"); s.detections = { state: "unavailable", accountAlias: null, messageAlias: null, records: [] }; s.scans = { state: "unavailable", lookups: [] };
    expect(unscored(s).dataQuality).toBe("unavailable");
  });
  it("retains fully populated unscored observations instead of emptying the report", () => {
    const s = base(); s.message.returnedMessageAlias = "other";
    const f = unscored(s);
    expect(f.detections.records).toHaveLength(5); expect(f.scans.lookups).toHaveLength(5);
    expect(f.summary).toMatchObject({ emailMaliciousFindingRows: 2, rawMaliciousFalse: 2, rawMaliciousTrue: 2, matchedReferences: 0 });
    expect(f.scans).toEqual(expected().scans);
  });
  it("reconstructs canonical array order without changing observations", () => {
    const s = base(); s.detections.records.reverse(); s.scans.lookups.reverse();
    expect(findings(s)).toEqual(expected());
  });
  it("rejects duplicate finding aliases and requested tuples", () => {
    const duplicateFinding = single(); duplicateFinding.detections.records.push(structuredClone(duplicateFinding.detections.records[0]!));
    const duplicateLookup = single(); duplicateLookup.scans.lookups.push(structuredClone(duplicateLookup.scans.lookups[0]!));
    for (const s of [duplicateFinding, duplicateLookup]) expect(EmailUrlVerdictInput.safeParse(s).success).toBe(false);
  });
  it("rejects metadata on absent observations and rows on unavailable sources", () => {
    const changes: Array<(s: Input) => void> = [
      s => { s.message.outcome = "unknown"; }, s => { s.scans.lookups[0]!.outcome = "confirmed_absent"; },
      s => { s.detections.state = "unavailable"; }, s => { s.detections.records = []; s.detections.state = "unavailable"; },
      s => { s.scans.state = "unavailable"; },
    ];
    for (const change of changes) { const s = single(); change(s); expect(EmailUrlVerdictInput.safeParse(s).success).toBe(false); }
  });
  it("rejects unsupported fields, payload-shaped aliases, excessive inputs and invalid time", () => {
    const cases: unknown[] = [{ ...single(), payload: "unsupported" }];
    const manyFindings = single(); manyFindings.detections.records = Array.from({ length: 9 }, (_, i) => ({ ...manyFindings.detections.records[0]!, alias: `f_${i}` })); cases.push(manyFindings);
    const manyScans = single(); manyScans.scans.lookups = Array.from({ length: 9 }, (_, i) => found(`url_${i}`)); cases.push(manyScans);
    const long = single(); long.messageAlias = "x".repeat(49); cases.push(long);
    const url = single(); url.detections.records[0]!.urlAlias = "https://example.invalid/"; cases.push(url);
    const lowTime = single(); lowTime.capturedAt = 0; cases.push(lowTime);
    const floatTime = single(); floatTime.message.sentAt = 1.5; cases.push(floatTime);
    const bigTime = single(); bigTime.scans.lookups[0]!.scannedAt = 4_102_444_801; cases.push(bigTime);
    const wrongLabel = single() as unknown as { message: { disposition: string } }; wrongLabel.message.disposition = "malicious"; cases.push(wrongLabel);
    for (const s of cases) expect(() => assessEmailUrlVerdict(s, now)).toThrow();
  });
  it("rejects tampered derived identities, verdicts, chronology, reverse indexes and metrics", () => {
    const changes: Array<(f: Findings) => void> = [
      f => { f.message.accountIdentity = "unknown"; }, f => { f.message.messageIdentity = "mismatch"; }, f => { f.message.sentAgeSeconds = 0; },
      f => { f.detections.accountIdentity = "unknown"; }, f => { f.detections.messageIdentity = "unknown"; },
      f => { f.detections.records.reverse(); }, f => { f.scans.lookups.reverse(); },
      f => { f.detections.records[0]!.lookupIndex = 4; }, f => { f.detections.records[0]!.referenceStatus = "unknown"; },
      f => { f.detections.records[0]!.referenceReason = "scan_account_unknown"; }, f => { f.detections.records[0]!.verdictStatus = "not_malicious"; },
      f => { f.detections.records[0]!.verdictReason = "reported_false"; }, f => { f.detections.records[0]!.scanOffsetFromMessageSeconds = -50; },
      f => { f.scans.lookups[0]!.returnedAccountIdentity = "unknown"; }, f => { f.scans.lookups[0]!.returnedUrlIdentity = "mismatch"; },
      f => { f.scans.lookups[0]!.scannedAgeSeconds = 0; }, f => { f.scans.lookups[0]!.referencedBy.pop(); }, f => { f.scans.lookups[0]!.referencedBy.reverse(); },
      f => { f.unusedLookupIndexes = [4]; }, f => { f.summary.rawMaliciousFalse = 0; }, f => { f.summary.emailMaliciousFindingRows = 0; },
      f => { f.maliciousVerdictSharePercent = 66.66; }, f => { f.referenceResolutionCoverage = 1; }, f => { f.verdictCoverage = 1; }, f => { f.dataQuality = "complete"; },
    ];
    for (const change of changes) { const f = expected(); change(f); expect(EmailUrlVerdictFindings.safeParse(f).success).toBe(false); }
    expect(EmailUrlVerdictFindings.safeParse({ ...expected(), inferredPhishing: true }).success).toBe(false);
  });
  it("measures maximal bounded observations before enforcing every publication limit", () => {
    const id = (prefix: string, n: number) => `${prefix}_${n}`.padEnd(48, "x"), account = id("account", 0), messageAlias = id("message", 0), url = id("url", 0);
    const dense: Input = {
      scopeAlias: id("scope", 0), accountAlias: account, messageAlias, capturedAt: 4_102_444_800, basis: "supplied_email_url_scan_observations",
      message: { outcome: "found", returnedAccountAlias: account, returnedMessageAlias: messageAlias, sentAt: 1, disposition: "MALICIOUS-BEC" },
      detections: { state: "complete", accountAlias: account, messageAlias, records: Array.from({ length: 8 }, (_, i) => ({
        alias: id("finding", i), urlAlias: url, verdict: "MALICIOUS-BEC", categoryAlias: id("category", i),
      })) },
      scans: { state: "complete", lookups: Array.from({ length: 8 }, (_, i) => ({ requestedAccountAlias: account, requestedUrlAlias: id("url", i), outcome: "found",
        returnedAccountAlias: account, returnedUrlAlias: id("url", i), scanAlias: id("scan", i), hasVerdicts: true, malicious: false, scannedAt: 4_102_444_800,
      })) },
    };
    const degraded = structuredClone(dense); degraded.detections.state = "partial"; degraded.scans.state = "partial";
    const sparse = structuredClone(dense); for (const row of sparse.detections.records) row.urlAlias = id("omitted", 0);
    const mixed = structuredClone(dense); for (const row of mixed.detections.records.slice(0, 4)) row.urlAlias = id("url", 1);
    mixed.scans.lookups[1]!.returnedAccountAlias = null;
    const unscorable = structuredClone(dense); unscorable.message.returnedAccountAlias = id("wrong", 0);
    const reports = [dense, degraded, sparse, mixed, unscorable].map(s => assessEmailUrlVerdict(s, now));
    const canonical = reports.map(r => r.kind === "validated_candidate" ? r.envelope : { protocol: "hugr/unscored/1", tool: TOOL, error: "insufficient_evidence", findings: r.findings });
    const measurement = { tool: TOOL, detections: 8, scanLookups: 8, aliasLength: 48, inputBytes: bytes(dense),
      denseBytes: bytes(canonical[0]), degradedDenseBytes: bytes(canonical[1]), sparseBytes: bytes(canonical[2]), mixedBytes: bytes(canonical[3]), unscoredBytes: bytes(canonical[4]),
      providerCalls: 0, providerCallBasis: "source_review_only" };
    console.log("HUGR_EMAIL_URL_VERDICT_BOUND", JSON.stringify(measurement));
    for (const [i, r] of reports.entries()) {
      expect(bytes(canonical[i])).toBeLessThanOrEqual(20_000);
      if (r.kind === "validated_candidate") expect(prepareQualifiedEnvelope(TOOL, r.envelope, EmailUrlVerdictFindings).ok).toBe(true);
      else expect(EmailUrlVerdictFindings.safeParse(r.findings).success).toBe(true);
    }
    expect(findings(dense).summary).toMatchObject({ detectionRows: 8, matchedReferences: 8, nonMaliciousVerdicts: 8, usedLookups: 1, unusedLookups: 7 });
    expect(findings(dense).scans.lookups[0]!.referencedBy).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
    expect(findings(mixed)).toMatchObject({ maliciousVerdictSharePercent: 0, referenceResolutionCoverage: 0.5, verdictCoverage: 0.5 });
    expect(findings(unscorable).summary).toMatchObject({ unresolvedReferences: 8, usedLookups: 1, rawMaliciousFalse: 8 });
  });
});
