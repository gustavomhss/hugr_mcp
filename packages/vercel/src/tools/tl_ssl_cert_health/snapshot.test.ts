import { describe, it, expect } from "vitest";
import { prepareQualifiedEnvelope } from "@hugr-datadog/shared/protocol";
import {
  assessCertificateValidity, CertificateValidityInput, CertificateValidityFindings, TOOL,
} from "./snapshot.js";

const now = () => new Date("2026-01-01T00:00:00Z");
const complete = (alias: string, notBefore: number, notAfter: number) =>
  ({alias, state: "complete" as const, notBefore, notAfter});
const partial = (alias: string, notBefore: number | null, notAfter: number | null) =>
  ({alias, state: "partial" as const, notBefore, notAfter});
const unavailable = (alias: string) =>
  ({alias, state: "unavailable" as const, notBefore: null, notAfter: null});
const base = () => ({
  scopeAlias: "sample", asOf: 1000, reviewHorizonSeconds: 100,
  selectionState: "complete", basis: "supplied_x509_validity_intervals",
  rows: [complete("d", 100, 1101), complete("b", 1001, 1200), complete("a", 100, 999), complete("c", 900, 1100)],
});
const assess = (raw: unknown = base()) => {
  const result = assessCertificateValidity(raw, now);
  if (result.kind !== "validated_candidate") throw Error("expected scored report");
  const checked = prepareQualifiedEnvelope(TOOL, result.envelope, CertificateValidityFindings);
  if (!checked.ok) throw Error(checked.reason);
  return result.envelope;
};

describe(TOOL, () => {
  it("keeps all four temporal statuses and their explicit counts", () => {
    const e = assess();
    expect(e.findings.rows.map(r => [r.alias, r.check])).toEqual([
      ["a", "expired"], ["b", "not_yet_valid"], ["c", "within_review_horizon"], ["d", "beyond_review_horizon"],
    ]);
    expect(e.findings.counts).toEqual({
      selected: 4, comparable: 4, incomplete: 0, expired: 1, notYetValid: 1,
      withinReviewHorizon: 1, beyondReviewHorizon: 1, reviewFlags: 3,
    });
    expect(e.findings.reviewSharePercent).toBe(75);
    expect(e.decision).toMatchObject({score: 75, confidence: 1, verdict: "observed_certificate_validity_intervals"});
    expect(e.impact.affected_resources).toEqual(["a", "b", "c"]);
    expect(e.decision.score_semantics).toContain("not certificate trust");
    expect(e.impact.summary).toContain("no signature, chain, hostname, revocation, renewal, live TLS");
    expect(e.next_actions).toEqual([]);
  });

  it.each([
    {asOf: 999, check: "not_yet_valid"},
    {asOf: 1000, check: "beyond_review_horizon"},
    {asOf: 1001, check: "beyond_review_horizon"},
    {asOf: 1999, check: "within_review_horizon"},
    {asOf: 2000, check: "within_review_horizon"},
    {asOf: 2001, check: "expired"},
  ])("uses inclusive RFC endpoints at asOf=$asOf", ({asOf, check}) => {
    const e = assess({...base(), asOf, reviewHorizonSeconds: 10, rows: [complete("a", 1000, 2000)]});
    expect(e.findings.rows[0]).toEqual({
      ...complete("a", 1000, 2000), secondsUntilStart: 1000 - asOf, secondsUntilEnd: 2000 - asOf, check,
    });
  });

  it("uses an inclusive review horizon of zero without making the exact end expired", () => {
    const e = assess({...base(), reviewHorizonSeconds: 0, rows: [
      complete("a", 900, 1000), complete("b", 900, 1001), complete("c", 900, 999), complete("d", 1001, 1002),
    ]});
    expect(e.findings.rows.map(r => r.check)).toEqual([
      "within_review_horizon", "beyond_review_horizon", "expired", "not_yet_valid",
    ]);
    expect(e.findings.rows[0]?.secondsUntilEnd).toBe(0);
  });

  it("accepts the upper horizon and distinguishes its exact edge from the next second", () => {
    const horizon = 2_678_400;
    const e = assess({...base(), reviewHorizonSeconds: horizon, rows: [
      complete("a", 100, 1000 + horizon), complete("b", 100, 1001 + horizon),
    ]});
    expect(e.findings.rows.map(r => r.check)).toEqual(["within_review_horizon", "beyond_review_horizon"]);
    expect(e.decision.score).toBe(50);
    for (const invalid of [-1, 0.5, 2_678_401, null, "100", Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(CertificateValidityInput.safeParse({...base(), reviewHorizonSeconds: invalid}).success).toBe(false);
    }
  });

  it("excludes incomplete evidence from the denominator and retains partial selection", () => {
    const e = assess({...base(), rows: [...base().rows, partial("e", 900, null), unavailable("f")]});
    expect(e.findings.counts).toEqual({
      selected: 6, comparable: 4, incomplete: 2, expired: 1, notYetValid: 1,
      withinReviewHorizon: 1, beyondReviewHorizon: 1, reviewFlags: 3,
    });
    expect(e.decision).toMatchObject({score: 75, verdict: "partial_certificate_validity_observations"});
    expect(e.decision.confidence).toBeCloseTo(2 / 3);
    expect(e.degraded).toHaveLength(1);
    const selection = assess({...base(), selectionState: "partial"});
    expect(selection.decision).toMatchObject({score: 75, confidence: 1, verdict: "partial_certificate_validity_observations"});
    expect(selection.join.sources[0]?.status).toBe("degraded");
    expect(selection.degraded).toHaveLength(1);
  });

  it("retains each independently known partial endpoint and its signed delta", () => {
    const e = assess({...base(), rows: [complete("scored", 900, 1200),
      partial("a", 900, null), partial("b", 1001, null), partial("c", null, 999),
      partial("d", null, 1001), partial("e", 900, 1100), partial("f", null, null),
    ]});
    expect(e.findings.rows.filter(r => r.state === "partial")).toEqual([
      {...partial("a", 900, null), secondsUntilStart: -100, secondsUntilEnd: null, check: "incomplete"},
      {...partial("b", 1001, null), secondsUntilStart: 1, secondsUntilEnd: null, check: "incomplete"},
      {...partial("c", null, 999), secondsUntilStart: null, secondsUntilEnd: -1, check: "incomplete"},
      {...partial("d", null, 1001), secondsUntilStart: null, secondsUntilEnd: 1, check: "incomplete"},
      {...partial("e", 900, 1100), secondsUntilStart: -100, secondsUntilEnd: 100, check: "incomplete"},
      {...partial("f", null, null), secondsUntilStart: null, secondsUntilEnd: null, check: "incomplete"},
    ]);
    expect(e.findings.counts).toMatchObject({selected: 7, comparable: 1, incomplete: 6, reviewFlags: 0});
    expect(e.decision.score).toBe(0);
    expect(e.decision.confidence).toBeCloseTo(1 / 7);
  });

  it("distinguishes unavailable evidence from a known zero-duration interval", () => {
    const e = assess({...base(), reviewHorizonSeconds: 0, rows: [unavailable("a"), complete("b", 1000, 1000)]});
    expect(e.findings.rows).toEqual([
      {...unavailable("a"), secondsUntilStart: null, secondsUntilEnd: null, check: "incomplete"},
      {...complete("b", 1000, 1000), secondsUntilStart: 0, secondsUntilEnd: 0, check: "within_review_horizon"},
    ]);
    expect(e.decision).toMatchObject({score: 100, confidence: 0.5});
    for (const {asOf, check} of [
      {asOf: 999, check: "not_yet_valid"}, {asOf: 1000, check: "within_review_horizon"}, {asOf: 1001, check: "expired"},
    ]) {
      expect(assess({...base(), asOf, reviewHorizonSeconds: 0, rows: [complete("a", 1000, 1000)]}).findings.rows[0]?.check).toBe(check);
    }
  });

  it("returns unscored findings with known partial intervals when no complete row exists", () => {
    const input = {...base(), rows: [unavailable("b"), partial("a", 900, 1100)]};
    const result = assessCertificateValidity(input, now);
    expect(result).toEqual({
      kind: "not_scored", reason: "insufficient_evidence",
      findings: {
        scopeAlias: "sample", asOf: 1000, reviewHorizonSeconds: 100,
        selectionState: "complete", basis: "supplied_x509_validity_intervals",
        rows: [
          {...partial("a", 900, 1100), secondsUntilStart: -100, secondsUntilEnd: 100, check: "incomplete"},
          {...unavailable("b"), secondsUntilStart: null, secondsUntilEnd: null, check: "incomplete"},
        ],
        counts: {selected: 2, comparable: 0, incomplete: 2, expired: 0, notYetValid: 0, withinReviewHorizon: 0, beyondReviewHorizon: 0, reviewFlags: 0},
        reviewSharePercent: null,
      },
    });
    expect(assessCertificateValidity({...input, rows: [...input.rows].reverse()}, now)).toEqual(result);
    for (const r of [unavailable("a"), partial("a", 900, null), partial("a", null, 999), partial("a", null, null)]) {
      expect(assessCertificateValidity({...base(), rows: [r]}, now)).toMatchObject({
        kind: "not_scored", findings: {reviewSharePercent: null, counts: {selected: 1, comparable: 0, incomplete: 1}},
      });
    }
  });

  it("rejects reversed known intervals and contradictory null/state observations", () => {
    const invalidRows = [
      complete("a", 1001, 1000), partial("a", 1001, 1000),
      {...complete("a", 900, 1100), notBefore: null}, {...complete("a", 900, 1100), notAfter: null},
      {...complete("a", 900, 1100), notBefore: null, notAfter: null},
      {...unavailable("a"), notBefore: 900}, {...unavailable("a"), notAfter: 1100},
      {...unavailable("a"), notBefore: 900, notAfter: 1100},
      {alias: "a", state: "partial", notBefore: 900}, {alias: "a", state: "partial", notAfter: 1100},
      {...complete("a", 900, 1100), state: "unknown"},
    ];
    for (const r of invalidRows) {
      expect(CertificateValidityInput.safeParse({...base(), rows: [r]}).success).toBe(false);
    }
  });

  it("enforces epoch integer bounds and strict anonymous input fields", () => {
    for (const value of [0, -1, 1.5, 4_102_444_801, "1000", Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(CertificateValidityInput.safeParse({...base(), asOf: value}).success).toBe(false);
      expect(CertificateValidityInput.safeParse({...base(), rows: [{...complete("a", 900, 1100), notBefore: value}]}).success).toBe(false);
      expect(CertificateValidityInput.safeParse({...base(), rows: [{...complete("a", 900, 1100), notAfter: value}]}).success).toBe(false);
    }
    for (const raw of [
      {...base(), asOf: null}, {...base(), selectionState: "unavailable"}, {...base(), basis: "live_tls"},
      {...base(), teamId: "unsupported"}, {...base(), certificate: "unsupported"},
      {...base(), rows: [{...complete("a", 900, 1100), hostname: "unsupported"}]},
      {...base(), rows: [{...complete("a", 900, 1100), pem: "unsupported"}]},
      {...base(), rows: [{...complete("a", 900, 1100), autoRenew: true}]},
    ]) expect(CertificateValidityInput.safeParse(raw).success).toBe(false);
    for (const alias of ["", "x".repeat(49), "host.example", "a/b", "a b"]) {
      expect(CertificateValidityInput.safeParse({...base(), scopeAlias: alias}).success).toBe(false);
      expect(CertificateValidityInput.safeParse({...base(), rows: [complete(alias, 900, 1100)]}).success).toBe(false);
    }
  });

  it("rejects duplicate aliases and selections outside one through twenty-four rows", () => {
    for (const rows of [[], [complete("a", 900, 1100), partial("a", null, null)],
      Array.from({length: 25}, (_, i) => complete("a" + i, 900, 1100)),
    ]) expect(CertificateValidityInput.safeParse({...base(), rows}).success).toBe(false);
  });

  it("is invariant to supplied row order and does not derive the assessment time from now", () => {
    const input = {...base(), rows: [...base().rows, partial("e", 900, null), unavailable("f")]};
    expect(assess(input)).toEqual(assess({...input, rows: [...input.rows].reverse()}));
    expect(assess(input)).toEqual(assess({...input, rows: [...input.rows.slice(2), ...input.rows.slice(0, 2)]}));
    const later = assessCertificateValidity(input, () => new Date("2027-01-01T00:00:00Z"));
    if (later.kind !== "validated_candidate") throw Error("expected scored report");
    expect(later.envelope.findings).toEqual(assess(input).findings);
    expect(later.envelope.decision).toEqual(assess(input).decision);
  });

  it("retains twenty-four maximum aliases and timestamp bounds below 20,000 envelope bytes", () => {
    const rows = Array.from({length: 24}, (_, i) =>
      complete("a" + String(i).padStart(2, "0") + "x".repeat(45), 1, 4_102_444_800));
    const input = {...base(), scopeAlias: "s".repeat(48), asOf: 4_102_444_800, reviewHorizonSeconds: 2_678_400, rows};
    const e = assess(input);
    expect(e.findings.rows).toHaveLength(24);
    expect(e.impact.affected_resources).toHaveLength(24);
    expect(e.findings.rows.every(r => r.secondsUntilStart === -4_102_444_799 && r.secondsUntilEnd === 0)).toBe(true);
    expect(e.decision).toMatchObject({score: 100, confidence: 1});
    const checked = prepareQualifiedEnvelope(TOOL, e, CertificateValidityFindings);
    if (!checked.ok) throw Error(checked.reason);
    expect(checked.utf8Bytes).toBeLessThan(20_000);
    console.info("HUGR_BINDING_TOPOLOGY_VALIDITY " + JSON.stringify({
      tool: TOOL, rows: 24, inputBytes: Buffer.byteLength(JSON.stringify(input)),
      envelopeBytes: checked.utf8Bytes, providerCalls: 0,
    }));
  });
});
