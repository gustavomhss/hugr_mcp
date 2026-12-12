// Offline associations to caller-supplied existing scans; never initiates a scan.
import { z } from "zod";
import {
  observationId, epochSeconds, sourceState, compare, pct, snapshotReport, type SnapshotReport,
} from "@hugr-datadog/shared/protocol/snapshot";

export const TOOL = "cf_email_url_verdict_snapshot";
const nullableAlias = observationId.nullable();
const nullableTime = epochSeconds.nullable();
const label = z.enum(["MALICIOUS", "MALICIOUS-BEC", "SUSPICIOUS", "SPOOF", "SPAM", "BULK", "ENCRYPTED", "EXTERNAL", "NONE", "OTHER", "UNKNOWN"]);
const outcome = z.enum(["found", "confirmed_absent", "unknown"]);
const message = z.strictObject({ outcome, returnedAccountAlias: nullableAlias, returnedMessageAlias: nullableAlias, sentAt: nullableTime, disposition: label });
const detection = z.strictObject({ alias: observationId, urlAlias: nullableAlias, verdict: label, categoryAlias: nullableAlias });
const lookup = z.strictObject({
  requestedAccountAlias: observationId, requestedUrlAlias: observationId, outcome,
  returnedAccountAlias: nullableAlias, returnedUrlAlias: nullableAlias, scanAlias: nullableAlias,
  hasVerdicts: z.boolean().nullable(), malicious: z.boolean().nullable(), scannedAt: nullableTime,
});
const context = { scopeAlias: observationId, accountAlias: observationId, messageAlias: observationId,
  capturedAt: epochSeconds, basis: z.literal("supplied_email_url_scan_observations") };
const tuple = (a: string, b: string) => `${a}\0${b}`;
export const EmailUrlVerdictInput = z.strictObject({
  ...context, message,
  detections: z.strictObject({ state: sourceState, accountAlias: nullableAlias, messageAlias: nullableAlias, records: z.array(detection).max(8) }),
  scans: z.strictObject({ state: sourceState, lookups: z.array(lookup).max(8) }),
}).superRefine((s, ctx) => {
  if (s.message.outcome !== "found" && (s.message.returnedAccountAlias !== null || s.message.returnedMessageAlias !== null
    || s.message.sentAt !== null || s.message.disposition !== "UNKNOWN")) {
    ctx.addIssue({ code: "custom", path: ["message"], message: "Non-found message cannot assert returned identity or metadata" });
  }
  if (s.detections.state === "unavailable" && (s.detections.accountAlias !== null || s.detections.messageAlias !== null || s.detections.records.length)) {
    ctx.addIssue({ code: "custom", path: ["detections"], message: "Unavailable findings cannot assert source identity or records" });
  }
  if (new Set(s.detections.records.map(r => r.alias)).size !== s.detections.records.length) {
    ctx.addIssue({ code: "custom", path: ["detections", "records"], message: "Finding aliases must be unique" });
  }
  if (s.scans.state === "unavailable" && s.scans.lookups.length) {
    ctx.addIssue({ code: "custom", path: ["scans"], message: "Unavailable scan collection cannot contain observations" });
  }
  if (new Set(s.scans.lookups.map(r => tuple(r.requestedAccountAlias, r.requestedUrlAlias))).size !== s.scans.lookups.length) {
    ctx.addIssue({ code: "custom", path: ["scans", "lookups"], message: "Requested account/URL tuples must be unique" });
  }
  for (const [i, r] of s.scans.lookups.entries()) if (r.outcome !== "found" && (r.returnedAccountAlias !== null || r.returnedUrlAlias !== null
    || r.scanAlias !== null || r.hasVerdicts !== null || r.malicious !== null || r.scannedAt !== null)) {
    ctx.addIssue({ code: "custom", path: ["scans", "lookups", i], message: "Non-found scan cannot assert returned identity, flags or metadata" });
  }
});
type Input = z.infer<typeof EmailUrlVerdictInput>;
type Lookup = Input["scans"]["lookups"][number];
type Detection = Input["detections"]["records"][number];
const scopeIdentity = z.enum(["matched", "mismatch", "unknown"]);
const returnedIdentity = z.enum(["matched", "mismatch", "unknown", "not_returned"]);
const index = z.number().int().min(0).max(7), count = z.number().int().min(0).max(8);
const age = z.number().int().min(-4_102_444_799).max(4_102_444_799).nullable();
const detectionFinding = detection.extend({
  lookupIndex: index.nullable(), referenceStatus: z.enum(["matched", "confirmed_absent", "unknown"]),
  referenceReason: z.enum([
    "message_outcome_unknown", "message_confirmed_absent", "message_account_mismatch", "message_identity_mismatch",
    "detection_account_mismatch", "detection_message_mismatch", "message_account_unknown", "message_identity_unknown",
    "detection_account_unknown", "detection_message_unknown", "url_reference_unknown", "lookup_not_supplied",
    "lookup_outcome_unknown", "lookup_confirmed_absent", "scan_account_mismatch", "scan_url_mismatch", "scan_account_unknown",
    "scan_url_unknown", "identity_matched",
  ]),
  verdictStatus: z.enum(["malicious", "not_malicious", "unavailable", "unknown"]),
  verdictReason: z.enum(["lookup_absent", "reference_unresolved", "scan_has_no_verdicts", "verdict_availability_unknown", "malicious_flag_unknown", "reported_true", "reported_false"]),
  scanOffsetFromMessageSeconds: age,
});
const lookupFinding = lookup.extend({ returnedAccountIdentity: returnedIdentity, returnedUrlIdentity: returnedIdentity,
  scannedAgeSeconds: age, referencedBy: z.array(index).max(8) });
const findingsShape = z.strictObject({
  ...context,
  message: message.extend({ accountIdentity: returnedIdentity, messageIdentity: returnedIdentity, sentAgeSeconds: age }),
  detections: z.strictObject({ state: sourceState, accountAlias: nullableAlias, messageAlias: nullableAlias,
    records: z.array(detectionFinding).max(8), accountIdentity: scopeIdentity, messageIdentity: scopeIdentity }),
  scans: z.strictObject({ state: sourceState, lookups: z.array(lookupFinding).max(8) }),
  unusedLookupIndexes: z.array(index).max(8),
  summary: z.strictObject({
    detectionRows: count, referencedUrlRows: count, matchedReferences: count, absentReferences: count, unresolvedReferences: count,
    maliciousVerdicts: count, nonMaliciousVerdicts: count, unavailableVerdicts: count, unknownVerdicts: count,
    lookups: count, usedLookups: count, unusedLookups: count, foundLookups: count, absentLookups: count,
    unknownOutcomeLookups: count, rawHasVerdictsTrue: count, rawHasVerdictsFalse: count, rawMaliciousTrue: count,
    rawMaliciousFalse: count, emailMaliciousFindingRows: count,
  }),
  maliciousVerdictSharePercent: z.number().min(0).max(100).nullable(),
  referenceResolutionCoverage: z.number().min(0).max(1).nullable(), verdictCoverage: z.number().min(0).max(1).nullable(), dataQuality: sourceState,
});
type Findings = z.infer<typeof findingsShape>;
type DetectionFinding = z.infer<typeof detectionFinding>;
function scope(observed: string | null, requested: string): z.infer<typeof scopeIdentity> {
  return observed === null ? "unknown" : observed === requested ? "matched" : "mismatch";
}
function identity(result: Lookup["outcome"], observed: string | null, requested: string): z.infer<typeof returnedIdentity> {
  return result !== "found" ? "not_returned" : scope(observed, requested);
}
function resolve(s: Input, row: Detection, selected: Lookup | undefined): Pick<DetectionFinding, "referenceStatus" | "referenceReason"> {
  const m = s.message, d = s.detections;
  const reason: DetectionFinding["referenceReason"] = m.outcome === "unknown" ? "message_outcome_unknown"
    : m.outcome === "confirmed_absent" ? "message_confirmed_absent"
    : m.returnedAccountAlias !== null && m.returnedAccountAlias !== s.accountAlias ? "message_account_mismatch"
    : m.returnedMessageAlias !== null && m.returnedMessageAlias !== s.messageAlias ? "message_identity_mismatch"
    : d.accountAlias !== null && d.accountAlias !== s.accountAlias ? "detection_account_mismatch"
    : d.messageAlias !== null && d.messageAlias !== s.messageAlias ? "detection_message_mismatch"
    : m.returnedAccountAlias === null ? "message_account_unknown"
    : m.returnedMessageAlias === null ? "message_identity_unknown"
    : d.accountAlias === null ? "detection_account_unknown"
    : d.messageAlias === null ? "detection_message_unknown"
    : row.urlAlias === null ? "url_reference_unknown"
    : selected === undefined ? "lookup_not_supplied"
    : selected.outcome === "unknown" ? "lookup_outcome_unknown"
    : selected.outcome === "confirmed_absent" ? "lookup_confirmed_absent"
    : selected.returnedAccountAlias !== null && selected.returnedAccountAlias !== selected.requestedAccountAlias ? "scan_account_mismatch"
    : selected.returnedUrlAlias !== null && selected.returnedUrlAlias !== selected.requestedUrlAlias ? "scan_url_mismatch"
    : selected.returnedAccountAlias === null ? "scan_account_unknown"
    : selected.returnedUrlAlias === null ? "scan_url_unknown" : "identity_matched";
  return { referenceStatus: reason === "identity_matched" ? "matched" : reason === "lookup_confirmed_absent" ? "confirmed_absent" : "unknown", referenceReason: reason };
}
function verdict(status: DetectionFinding["referenceStatus"], selected: Lookup | undefined): Pick<DetectionFinding, "verdictStatus" | "verdictReason"> {
  const reason: DetectionFinding["verdictReason"] = status === "confirmed_absent" ? "lookup_absent"
    : status !== "matched" ? "reference_unresolved"
    : selected!.hasVerdicts === false ? "scan_has_no_verdicts"
    : selected!.hasVerdicts === null ? "verdict_availability_unknown"
    : selected!.malicious === null ? "malicious_flag_unknown"
    : selected!.malicious ? "reported_true" : "reported_false";
  return { verdictStatus: reason === "reported_true" ? "malicious" : reason === "reported_false" ? "not_malicious"
    : reason === "scan_has_no_verdicts" ? "unavailable" : "unknown", verdictReason: reason };
}
function messageGap(s: Input): boolean {
  return s.message.outcome !== "found" || scope(s.message.returnedAccountAlias, s.accountAlias) !== "matched"
    || scope(s.message.returnedMessageAlias, s.messageAlias) !== "matched" || s.message.sentAt === null || s.message.disposition === "UNKNOWN";
}
function detectionGap(s: Input): boolean {
  return s.detections.state !== "complete" || scope(s.detections.accountAlias, s.accountAlias) !== "matched"
    || scope(s.detections.messageAlias, s.messageAlias) !== "matched"
    || s.detections.records.some(r => r.urlAlias === null || r.categoryAlias === null || r.verdict === "UNKNOWN");
}
function scanGap(s: Input): boolean {
  const keys = new Set(s.scans.lookups.map(r => tuple(r.requestedAccountAlias, r.requestedUrlAlias)));
  return s.scans.state !== "complete" || s.scans.lookups.some(r => r.outcome === "unknown" || (r.outcome === "found"
    && (scope(r.returnedAccountAlias, r.requestedAccountAlias) !== "matched" || scope(r.returnedUrlAlias, r.requestedUrlAlias) !== "matched"
      || r.scanAlias === null || r.scannedAt === null || r.hasVerdicts === null
      || (r.hasVerdicts === true && r.malicious === null) || (r.hasVerdicts === false && r.malicious === true))))
    || s.detections.records.some(r => r.urlAlias !== null && !keys.has(tuple(s.accountAlias, r.urlAlias)));
}
function derive(s: Input): Findings {
  const lookups: z.infer<typeof lookupFinding>[] = [...s.scans.lookups]
    .sort((a, b) => compare(a.requestedAccountAlias, b.requestedAccountAlias) || compare(a.requestedUrlAlias, b.requestedUrlAlias))
    .map(r => ({ ...r, returnedAccountIdentity: identity(r.outcome, r.returnedAccountAlias, r.requestedAccountAlias),
      returnedUrlIdentity: identity(r.outcome, r.returnedUrlAlias, r.requestedUrlAlias),
      scannedAgeSeconds: r.scannedAt === null ? null : s.capturedAt - r.scannedAt, referencedBy: [] }));
  const indexes = new Map(lookups.map((r, i) => [tuple(r.requestedAccountAlias, r.requestedUrlAlias), i]));
  const records = [...s.detections.records].sort((a, b) => compare(a.alias, b.alias)).map((r, i) => {
    const lookupIndex = r.urlAlias === null ? null : indexes.get(tuple(s.accountAlias, r.urlAlias)) ?? null;
    const selected = lookupIndex === null ? undefined : lookups[lookupIndex];
    if (selected) selected.referencedBy.push(i);
    const reference = resolve(s, r, selected);
    return { ...r, lookupIndex, ...reference, ...verdict(reference.referenceStatus, selected),
      scanOffsetFromMessageSeconds: selected?.outcome === "found" && selected.scannedAt !== null && s.message.outcome === "found" && s.message.sentAt !== null
        ? selected.scannedAt - s.message.sentAt : null };
  });
  const unusedLookupIndexes = lookups.flatMap((r, i) => r.referencedBy.length ? [] : [i]);
  const matchedReferences = records.filter(r => r.referenceStatus === "matched").length;
  const absentReferences = records.filter(r => r.referenceStatus === "confirmed_absent").length;
  const unresolvedReferences = records.filter(r => r.referenceStatus === "unknown").length;
  const maliciousVerdicts = records.filter(r => r.verdictStatus === "malicious").length;
  const nonMaliciousVerdicts = records.filter(r => r.verdictStatus === "not_malicious").length;
  const comparable = maliciousVerdicts + nonMaliciousVerdicts;
  return {
    scopeAlias: s.scopeAlias, accountAlias: s.accountAlias, messageAlias: s.messageAlias, capturedAt: s.capturedAt, basis: s.basis,
    message: { ...s.message, accountIdentity: identity(s.message.outcome, s.message.returnedAccountAlias, s.accountAlias),
      messageIdentity: identity(s.message.outcome, s.message.returnedMessageAlias, s.messageAlias),
      sentAgeSeconds: s.message.sentAt === null ? null : s.capturedAt - s.message.sentAt },
    detections: { state: s.detections.state, accountAlias: s.detections.accountAlias, messageAlias: s.detections.messageAlias,
      records, accountIdentity: scope(s.detections.accountAlias, s.accountAlias), messageIdentity: scope(s.detections.messageAlias, s.messageAlias) },
    scans: { state: s.scans.state, lookups }, unusedLookupIndexes,
    summary: {
      detectionRows: records.length, referencedUrlRows: records.filter(r => r.urlAlias !== null).length,
      matchedReferences, absentReferences, unresolvedReferences, maliciousVerdicts, nonMaliciousVerdicts,
      unavailableVerdicts: records.filter(r => r.verdictStatus === "unavailable").length, unknownVerdicts: records.filter(r => r.verdictStatus === "unknown").length,
      lookups: lookups.length, usedLookups: lookups.length - unusedLookupIndexes.length, unusedLookups: unusedLookupIndexes.length,
      foundLookups: lookups.filter(r => r.outcome === "found").length, absentLookups: lookups.filter(r => r.outcome === "confirmed_absent").length,
      unknownOutcomeLookups: lookups.filter(r => r.outcome === "unknown").length,
      rawHasVerdictsTrue: lookups.filter(r => r.hasVerdicts === true).length, rawHasVerdictsFalse: lookups.filter(r => r.hasVerdicts === false).length,
      rawMaliciousTrue: lookups.filter(r => r.malicious === true).length, rawMaliciousFalse: lookups.filter(r => r.malicious === false).length,
      emailMaliciousFindingRows: records.filter(r => r.verdict === "MALICIOUS" || r.verdict === "MALICIOUS-BEC").length,
    },
    maliciousVerdictSharePercent: comparable ? pct(maliciousVerdicts, comparable) : null,
    referenceResolutionCoverage: records.length ? (matchedReferences + absentReferences) / records.length : null,
    verdictCoverage: records.length ? comparable / records.length : null,
    dataQuality: s.message.outcome === "unknown" && s.detections.state === "unavailable" && s.scans.state === "unavailable" ? "unavailable"
      : messageGap(s) || detectionGap(s) || scanGap(s) || unresolvedReferences > 0
        || records.some(r => r.referenceStatus === "matched" && r.verdictStatus === "unknown") ? "partial" : "complete",
  };
}
export const EmailUrlVerdictFindings = findingsShape.superRefine((f, ctx) => {
  const parsed = EmailUrlVerdictInput.safeParse({
    scopeAlias: f.scopeAlias, accountAlias: f.accountAlias, messageAlias: f.messageAlias, capturedAt: f.capturedAt, basis: f.basis,
    message: { outcome: f.message.outcome, returnedAccountAlias: f.message.returnedAccountAlias,
      returnedMessageAlias: f.message.returnedMessageAlias, sentAt: f.message.sentAt, disposition: f.message.disposition },
    detections: { state: f.detections.state, accountAlias: f.detections.accountAlias, messageAlias: f.detections.messageAlias,
      records: f.detections.records.map(r => ({ alias: r.alias, urlAlias: r.urlAlias, verdict: r.verdict, categoryAlias: r.categoryAlias })) },
    scans: { state: f.scans.state, lookups: f.scans.lookups.map(r => ({ requestedAccountAlias: r.requestedAccountAlias,
      requestedUrlAlias: r.requestedUrlAlias, outcome: r.outcome, returnedAccountAlias: r.returnedAccountAlias,
      returnedUrlAlias: r.returnedUrlAlias, scanAlias: r.scanAlias, hasVerdicts: r.hasVerdicts, malicious: r.malicious, scannedAt: r.scannedAt })) },
  });
  if (!parsed.success || JSON.stringify(f) !== JSON.stringify(derive(parsed.data))) {
    ctx.addIssue({ code: "custom", message: "Findings must retain canonical observations and exact independent identities, verdicts, chronology, indexes, counts and quality" });
  }
});

export function assessEmailUrlVerdict(raw: unknown, now: () => Date = () => new Date()): SnapshotReport<Findings> {
  const s = EmailUrlVerdictInput.parse(raw), findings = EmailUrlVerdictFindings.parse(derive(s));
  if (findings.maliciousVerdictSharePercent === null) return { kind: "not_scored", reason: "insufficient_evidence", findings };
  const confidence = findings.verdictCoverage!, partial = findings.dataQuality !== "complete";
  return snapshotReport({
    tool: TOOL, scope: { scope: s.scopeAlias, account: s.accountAlias, message: s.messageAlias, captured_at: s.capturedAt, source: "supplied email findings and existing scan observations" },
    decision: {
      verdict: partial ? "partial_email_url_verdict_observations" : "observed_email_url_verdict_observations",
      headline: `${findings.summary.maliciousVerdicts} / ${findings.summary.maliciousVerdicts + findings.summary.nonMaliciousVerdicts} comparable supplied URL finding rows have a reported malicious scan flag.`,
      score: findings.maliciousVerdictSharePercent,
      score_semantics: "Reported malicious / comparable supplied URL finding rows (%). Describes existing selected scan flags, not email severity, URL safety, scanner accuracy, bypass or incident likelihood.",
      confidence, counts: findings.summary,
      rationale: [
        "Each URL reference selects an exact requested account/URL tuple; message, finding collection and returned scan identities must match.",
        "Reference identity, verdict availability and malicious flags are independent. Missing observations never become explicit absence or a false flag.",
        "Confidence is comparable verdict rows / supplied finding rows. Email labels, unused scans and signed chronology remain context, not substitute verdicts.",
      ],
    },
    sources: [
      { source: "supplied_email_message", status: messageGap(s) ? "degraded" : "ok", records: s.message.outcome === "found" ? 1 : 0 },
      { source: "supplied_email_url_findings", status: detectionGap(s) ? "degraded" : "ok", records: s.detections.records.length },
      { source: "supplied_existing_scan_observations", status: scanGap(s) ? "degraded" : "ok", records: s.scans.lookups.length },
    ],
    degraded: partial ? [{ source: s.basis, code: "partial_data", reason: "Incomplete selections, identity disagreements or unknown context remain visible.",
      impact: "Only explicit comparable scanner flags enter the share; complete unscored observations remain available.", confidence_penalty: 1 - confidence }] : [],
    affected: [], impact: "Supplied email and existing scan observations only; no live maliciousness, severity, containment need or causal finding is established.",
    skillPath: "packages/cloudflare/src/tools/tl_threat_triage/MIGRATION.md",
    rules: [
      "Supply at most eight URL findings and eight caller-selected existing scan observations. No newest-scan or complete-search claim is made.",
      "hasVerdicts=false never supplies a usable malicious flag. Reported false, unknown and explicit scan absence remain different observations.",
      "All aliases, labels, lookup identities, reciprocal references and signed time offsets survive scored and unscored output, including unused or mismatched scans.",
      "Use non-sensitive aliases. No URL, content, credential, request, scan, persistence, mutation or automatic action is accepted or executed; provenance is not independently verified.",
    ], findings,
  }, now);
}
