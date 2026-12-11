// Supplied X.509 validity interval arithmetic only; no certificate or TLS access.
import { z } from "zod";
import {
  observationId, epochSeconds, pct, compare, snapshotReport, type SnapshotReport,
} from "@hugr-datadog/shared/protocol/snapshot";

export const TOOL = "vercel_certificate_validity_snapshot";
const reviewHorizonSeconds = z.number().int().min(0).max(2_678_400);
const signedSeconds = z.number().int().min(-4_102_444_799).max(4_102_444_799);
const count = z.number().int().min(0).max(24);
const row = z.strictObject({
  alias: observationId,
  state: z.enum(["complete", "partial", "unavailable"]),
  notBefore: epochSeconds.nullable(),
  notAfter: epochSeconds.nullable(),
});

export const CertificateValidityInput = z.strictObject({
  scopeAlias: observationId,
  asOf: epochSeconds,
  reviewHorizonSeconds,
  selectionState: z.enum(["complete", "partial"]),
  basis: z.literal("supplied_x509_validity_intervals"),
  rows: z.array(row).min(1).max(24),
}).superRefine((s, ctx) => {
  if (new Set(s.rows.map(r => r.alias)).size !== s.rows.length) {
    ctx.addIssue({code: "custom", message: "Duplicate observation alias"});
  }
  for (const r of s.rows) {
    if ((r.state === "complete" && (r.notBefore === null || r.notAfter === null))
      || (r.state === "unavailable" && (r.notBefore !== null || r.notAfter !== null))) {
      ctx.addIssue({code: "custom", message: "Inconsistent validity interval observation state"});
    }
    if (r.notBefore !== null && r.notAfter !== null && r.notAfter < r.notBefore) {
      ctx.addIssue({code: "custom", message: "Validity end precedes the supplied start"});
    }
  }
});

export const CertificateValidityFindings = z.strictObject({
  scopeAlias: observationId,
  asOf: epochSeconds,
  reviewHorizonSeconds,
  selectionState: CertificateValidityInput.shape.selectionState,
  basis: CertificateValidityInput.shape.basis,
  rows: z.array(row.extend({
    secondsUntilStart: signedSeconds.nullable(),
    secondsUntilEnd: signedSeconds.nullable(),
    check: z.enum([
      "not_yet_valid", "expired", "within_review_horizon", "beyond_review_horizon", "incomplete",
    ]),
  })).min(1).max(24),
  counts: z.strictObject({
    selected: count,
    comparable: count,
    incomplete: count,
    expired: count,
    notYetValid: count,
    withinReviewHorizon: count,
    beyondReviewHorizon: count,
    reviewFlags: count,
  }),
  reviewSharePercent: z.number().min(0).max(100).nullable(),
});
type Findings = z.infer<typeof CertificateValidityFindings>;
type Row = Findings["rows"][number];

export function assessCertificateValidity(
  raw: unknown, now: () => Date = () => new Date(),
): SnapshotReport<Findings> {
  const s = CertificateValidityInput.parse(raw);
  const rows = s.rows.map<Row>(r => {
    const secondsUntilStart = r.notBefore === null ? null : r.notBefore - s.asOf;
    const secondsUntilEnd = r.notAfter === null ? null : r.notAfter - s.asOf;
    let check: Row["check"] = "incomplete";
    if (r.state === "complete" && r.notBefore !== null && r.notAfter !== null) {
      // RFC 5280 section 4.1.2.5 includes both notBefore and notAfter.
      check = s.asOf < r.notBefore ? "not_yet_valid"
        : s.asOf > r.notAfter ? "expired"
        : r.notAfter - s.asOf <= s.reviewHorizonSeconds ? "within_review_horizon"
        : "beyond_review_horizon";
    }
    return {...r, secondsUntilStart, secondsUntilEnd, check};
  }).sort((a, b) => compare(a.alias, b.alias));
  const expired = rows.filter(r => r.check === "expired").length;
  const notYetValid = rows.filter(r => r.check === "not_yet_valid").length;
  const withinReviewHorizon = rows.filter(r => r.check === "within_review_horizon").length;
  const beyondReviewHorizon = rows.filter(r => r.check === "beyond_review_horizon").length;
  const reviewFlags = expired + notYetValid + withinReviewHorizon;
  const comparable = reviewFlags + beyondReviewHorizon;
  const counts = {
    selected: rows.length, comparable, incomplete: rows.length - comparable,
    expired, notYetValid, withinReviewHorizon, beyondReviewHorizon, reviewFlags,
  };
  const findings = CertificateValidityFindings.parse({
    scopeAlias: s.scopeAlias, asOf: s.asOf, reviewHorizonSeconds: s.reviewHorizonSeconds,
    selectionState: s.selectionState, basis: s.basis, rows, counts,
    reviewSharePercent: comparable ? pct(reviewFlags, comparable) : null,
  });
  if (findings.reviewSharePercent === null) {
    return {kind: "not_scored", reason: "insufficient_evidence", findings};
  }
  const coverage = comparable / counts.selected;
  const partial = s.selectionState === "partial" || counts.incomplete > 0;
  const affected = rows.filter(r => r.check === "expired" || r.check === "not_yet_valid"
    || r.check === "within_review_horizon").map(r => r.alias);
  return snapshotReport({
    tool: TOOL,
    scope: {
      scope: s.scopeAlias, as_of: s.asOf, review_horizon_seconds: s.reviewHorizonSeconds,
      source: "supplied anonymous X.509 validity intervals",
    },
    decision: {
      verdict: partial ? "partial_certificate_validity_observations" : "observed_certificate_validity_intervals",
      headline: reviewFlags + " / " + comparable + " comparable supplied validity intervals have temporal review flags.",
      score: findings.reviewSharePercent,
      score_semantics: "Expired, not-yet-valid or within-horizon complete rows / comparable supplied rows (%); a temporal review share, not certificate trust or TLS/domain health.",
      confidence: coverage,
      counts,
      rationale: ["RFC 5280 section 4.1.2.5 includes both endpoints. Complete rows inside the interval are within the review horizon when notAfter minus asOf is at most the supplied horizon; incomplete rows retain known endpoints and signed deltas without classification."],
    },
    sources: [{source: "supplied_x509_validity_intervals", status: partial ? "degraded" : "ok", records: rows.length}],
    degraded: partial ? [{
      source: "supplied_x509_validity_intervals", code: "partial_data",
      reason: "Incomplete selection or validity interval observations.",
      impact: "Incomplete rows are excluded from the temporal review share; no fleet inference.",
      confidence_penalty: 1 - coverage,
    }] : [],
    affected,
    impact: "Supplied temporal validity only; no signature, chain, hostname, revocation, renewal, live TLS or domain-health assurance.",
    skillPath: "packages/vercel/src/tools/tl_ssl_cert_health/MIGRATION.md",
    rules: [
      "Supply anonymous aliases and normalized integer validity timestamps; no raw certificates, hostnames, domains, certificate identifiers or credentials.",
      "Both validity endpoints are inclusive. A known zero-duration interval differs from unavailable evidence; partial rows remain incomplete even when both endpoints are supplied.",
      "No provider access, live TLS checks, configuration changes or automatic remediation. Review flags do not establish certificate trust or renewal behavior.",
    ],
    findings,
  }, now);
}
