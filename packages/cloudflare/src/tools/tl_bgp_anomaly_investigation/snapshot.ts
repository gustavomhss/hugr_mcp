// Exact association of supplied prefix aliases and independent source-labeled observations.
// No routing collection, CIDR inference, ASN identity, legitimacy or impact conclusion.
import { z } from "zod";
import {
  observationId, epochSeconds, sourceState, compare, pct, snapshotReport,
  type SnapshotReport,
} from "@hugr-datadog/shared/protocol/snapshot";

export const TOOL = "cf_bgp_prefix_event_association_snapshot";
const prefixRef = z.discriminatedUnion("state", [
  z.strictObject({ state: z.literal("known"), alias: observationId }),
  z.strictObject({ state: z.literal("unknown") }),
]);
const announcement = z.strictObject({ announcementAlias: observationId, prefixRef });
const event = z.strictObject({ eventAlias: observationId, prefixRef, observedAt: epochSeconds.nullable() });
const context = {
  scopeAlias: observationId, capturedAt: epochSeconds,
  basis: z.literal("supplied_exact_prefix_event_associations"),
  selectionState: sourceState, announcementsState: sourceState, hijacksState: sourceState, leaksState: sourceState,
};

export const BgpPrefixEventAssociationInput = z.strictObject({
  ...context,
  selectedPrefixes: z.array(observationId).max(8),
  announcements: z.array(announcement).max(8),
  hijacks: z.array(event).max(8),
  leaks: z.array(event).max(8),
}).superRefine((s, ctx) => {
  for (const [path, state, aliases] of [
    ["selectedPrefixes", s.selectionState, s.selectedPrefixes],
    ["announcements", s.announcementsState, s.announcements.map(r => r.announcementAlias)],
    ["hijacks", s.hijacksState, s.hijacks.map(r => r.eventAlias)],
    ["leaks", s.leaksState, s.leaks.map(r => r.eventAlias)],
  ] as const) {
    if (new Set(aliases).size !== aliases.length) ctx.addIssue({ code: "custom", path: [path], message: "Duplicate alias within a source family" });
    if (state === "unavailable" && aliases.length > 0) ctx.addIssue({ code: "custom", path: [path], message: "Unavailable source must contain no observations" });
  }
});
type Input = z.infer<typeof BgpPrefixEventAssociationInput>;
const index = z.number().int().min(0).max(7);
const count = z.number().int().min(0).max(8);
const classification = z.enum(["observed_match", "no_match_in_supplied_set", "unknown"]);
const reason = z.enum([
  "matching_both_event_families", "matching_hijack_events", "matching_leak_events",
  "complete_event_sets_without_match", "incomplete_event_sources", "unknown_event_prefix_references",
  "incomplete_event_sources_and_unknown_references",
]);
const prefixFinding = z.strictObject({
  alias: observationId,
  announcementIndexes: z.array(index).max(8), hijackIndexes: z.array(index).max(8), leakIndexes: z.array(index).max(8),
  classification, reason,
});

function derive(s: Input) {
  const aliases = [...s.selectedPrefixes].sort(compare);
  const selected = new Map(aliases.map((alias, i) => [alias, i]));
  const selectedIndex = (ref: z.infer<typeof prefixRef>) => ref.state === "known" ? selected.get(ref.alias) ?? null : null;
  const announcements = [...s.announcements].sort((a, b) => compare(a.announcementAlias, b.announcementAlias))
    .map(r => ({ ...r, prefixIndex: selectedIndex(r.prefixRef) }));
  const hijacks = [...s.hijacks].sort((a, b) => compare(a.eventAlias, b.eventAlias))
    .map(r => ({ ...r, prefixIndex: selectedIndex(r.prefixRef) }));
  const leaks = [...s.leaks].sort((a, b) => compare(a.eventAlias, b.eventAlias))
    .map(r => ({ ...r, prefixIndex: selectedIndex(r.prefixRef) }));
  const completeEvents = s.hijacksState === "complete" && s.leaksState === "complete";
  const unknownEventReferences = [...hijacks, ...leaks].some(r => r.prefixRef.state === "unknown");
  const matchingIndexes = (rows: { prefixIndex: number | null }[], i: number) => rows.flatMap((r, j) => r.prefixIndex === i ? [j] : []);
  const prefixes: z.infer<typeof prefixFinding>[] = aliases.map((alias, i) => {
    const announcementIndexes = matchingIndexes(announcements, i), hijackIndexes = matchingIndexes(hijacks, i), leakIndexes = matchingIndexes(leaks, i);
    let result: z.infer<typeof classification>, why: z.infer<typeof reason>;
    if (hijackIndexes.length > 0 || leakIndexes.length > 0) {
      result = "observed_match";
      why = hijackIndexes.length > 0 && leakIndexes.length > 0 ? "matching_both_event_families"
        : hijackIndexes.length > 0 ? "matching_hijack_events" : "matching_leak_events";
    } else if (completeEvents && !unknownEventReferences) {
      result = "no_match_in_supplied_set"; why = "complete_event_sets_without_match";
    } else {
      result = "unknown";
      why = !completeEvents && unknownEventReferences ? "incomplete_event_sources_and_unknown_references"
        : !completeEvents ? "incomplete_event_sources" : "unknown_event_prefix_references";
    }
    return { alias, announcementIndexes, hijackIndexes, leakIndexes, classification: result, reason: why };
  });
  const observedMatchPrefixes = prefixes.filter(r => r.classification === "observed_match").length;
  const noMatchPrefixes = prefixes.filter(r => r.classification === "no_match_in_supplied_set").length;
  const determinatePrefixes = observedMatchPrefixes + noMatchPrefixes;
  const usedAnnouncements = announcements.filter(r => r.prefixIndex !== null).length;
  const usedHijacks = hijacks.filter(r => r.prefixIndex !== null).length;
  const usedLeaks = leaks.filter(r => r.prefixIndex !== null).length;
  const counts = {
    selectedPrefixes: prefixes.length, prefixesWithAnnouncements: prefixes.filter(r => r.announcementIndexes.length > 0).length,
    observedMatchPrefixes, noMatchPrefixes, unknownPrefixes: prefixes.length - determinatePrefixes, determinatePrefixes,
    suppliedAnnouncements: announcements.length, usedAnnouncements, unusedAnnouncements: announcements.length - usedAnnouncements,
    suppliedHijacks: hijacks.length, usedHijacks, unusedHijacks: hijacks.length - usedHijacks,
    suppliedLeaks: leaks.length, usedLeaks, unusedLeaks: leaks.length - usedLeaks,
    unknownAnnouncementReferences: announcements.filter(r => r.prefixRef.state === "unknown").length,
    unknownHijackReferences: hijacks.filter(r => r.prefixRef.state === "unknown").length,
    unknownLeakReferences: leaks.filter(r => r.prefixRef.state === "unknown").length,
    unknownHijackTimes: hijacks.filter(r => r.observedAt === null).length,
    unknownLeakTimes: leaks.filter(r => r.observedAt === null).length,
  };
  const partial = [s.selectionState, s.announcementsState, s.hijacksState, s.leaksState].some(state => state !== "complete")
    || counts.unknownPrefixes > 0 || counts.unknownAnnouncementReferences > 0 || unknownEventReferences
    || counts.unknownHijackTimes > 0 || counts.unknownLeakTimes > 0;
  const { selectedPrefixes: _selected, ...retained } = s;
  return {
    ...retained, prefixes, announcements, hijacks, leaks, counts,
    coverage: { state: partial ? "partial" as const : "complete" as const,
      determinatePrefixFraction: prefixes.length > 0 ? determinatePrefixes / prefixes.length : null },
    observedAssociationSharePercent: determinatePrefixes > 0 ? pct(observedMatchPrefixes, determinatePrefixes) : null,
  };
}

export const BgpPrefixEventAssociationFindings = z.strictObject({
  ...context,
  prefixes: z.array(prefixFinding).max(8),
  announcements: z.array(announcement.extend({ prefixIndex: index.nullable() })).max(8),
  hijacks: z.array(event.extend({ prefixIndex: index.nullable() })).max(8),
  leaks: z.array(event.extend({ prefixIndex: index.nullable() })).max(8),
  counts: z.strictObject({
    selectedPrefixes: count, prefixesWithAnnouncements: count, observedMatchPrefixes: count, noMatchPrefixes: count,
    unknownPrefixes: count, determinatePrefixes: count,
    suppliedAnnouncements: count, usedAnnouncements: count, unusedAnnouncements: count,
    suppliedHijacks: count, usedHijacks: count, unusedHijacks: count, suppliedLeaks: count, usedLeaks: count, unusedLeaks: count,
    unknownAnnouncementReferences: count, unknownHijackReferences: count, unknownLeakReferences: count,
    unknownHijackTimes: count, unknownLeakTimes: count,
  }),
  coverage: z.strictObject({ state: z.enum(["complete", "partial"]), determinatePrefixFraction: z.number().min(0).max(1).nullable() }),
  observedAssociationSharePercent: z.number().min(0).max(100).nullable(),
}).superRefine((f, ctx) => {
  const { prefixes, announcements, hijacks, leaks, counts: _counts, coverage: _coverage, observedAssociationSharePercent: _share, ...base } = f;
  const parsed = BgpPrefixEventAssociationInput.safeParse({
    ...base, selectedPrefixes: prefixes.map(r => r.alias),
    announcements: announcements.map(({ prefixIndex: _index, ...r }) => r),
    hijacks: hijacks.map(({ prefixIndex: _index, ...r }) => r),
    leaks: leaks.map(({ prefixIndex: _index, ...r }) => r),
  });
  if (!parsed.success) {
    ctx.addIssue({ code: "custom", message: "Findings contain inconsistent source observations" });
    return;
  }
  const expected = derive(parsed.data);
  for (const key of ["prefixes", "announcements", "hijacks", "leaks", "counts", "coverage", "observedAssociationSharePercent"] as const) {
    if (JSON.stringify(f[key]) !== JSON.stringify(expected[key])) ctx.addIssue({ code: "custom", path: [key], message: "Derived evidence must match retained observations" });
  }
});
type Findings = z.infer<typeof BgpPrefixEventAssociationFindings>;

export function assessBgpPrefixEventAssociation(raw: unknown, now: () => Date = () => new Date()): SnapshotReport<Findings> {
  const s = BgpPrefixEventAssociationInput.parse(raw);
  const findings = BgpPrefixEventAssociationFindings.parse(derive(s));
  if (findings.observedAssociationSharePercent === null) return { kind: "not_scored", reason: "insufficient_evidence", findings };
  const coverage = findings.coverage.determinatePrefixFraction!;
  const partial = findings.coverage.state === "partial";
  return snapshotReport({
    tool: TOOL,
    scope: { scope: s.scopeAlias, captured_at: s.capturedAt, source: "supplied exact prefix-alias association evidence" },
    decision: {
      verdict: partial ? "partial_prefix_event_associations" : "observed_prefix_event_associations",
      headline: findings.counts.observedMatchPrefixes + " / " + findings.counts.determinatePrefixes + " determinate selected prefixes have an exact supplied event association.",
      score: findings.observedAssociationSharePercent,
      score_semantics: "Selected prefixes with an exact supplied event association / selected prefixes with a determinate association state (%). Observed association share only; not attack, impact, routing failure, legitimacy or risk.",
      confidence: coverage, counts: findings.counts,
      rationale: [
        "Positive associations require an exact known prefix alias in a supplied event row. They remain observed when other rows or source selections are incomplete.",
        "No match is determinate only within two complete supplied event selections with no unknown prefix references. Otherwise omitted associations remain unknown; no global absence is inferred.",
        "Announcements, event multiplicity and timestamps never enter the score or confidence denominator. Hijack and leak are source-family labels, not independently verified attacks or operational effects.",
      ],
    },
    sources: [
      { source: "supplied_prefix_selection", status: s.selectionState === "complete" ? "ok" : "degraded", records: s.selectedPrefixes.length },
      { source: "supplied_announcements", status: s.announcementsState === "complete" && findings.counts.unknownAnnouncementReferences === 0 ? "ok" : "degraded", records: s.announcements.length },
      { source: "supplied_hijack_labeled_events", status: s.hijacksState === "complete" && findings.counts.unknownHijackReferences === 0 && findings.counts.unknownHijackTimes === 0 ? "ok" : "degraded", records: s.hijacks.length },
      { source: "supplied_leak_labeled_events", status: s.leaksState === "complete" && findings.counts.unknownLeakReferences === 0 && findings.counts.unknownLeakTimes === 0 ? "ok" : "degraded", records: s.leaks.length },
    ],
    degraded: partial ? [{ source: s.basis, code: "partial_data", reason: "Incomplete source selections, unknown prefix references or unknown event timestamps remain visible.",
      impact: "The share describes determinate selected associations only. Independent contextual uncertainty can coexist with full association coverage.", confidence_penalty: 1 - coverage }] : [],
    affected: [],
    impact: "Exact supplied associations only; no attacked or impacted address space, reachability change, routing legitimacy, traffic loss, authorization or operational cause is established.",
    skillPath: "packages/cloudflare/src/tools/tl_bgp_anomaly_investigation/MIGRATION.md",
    rules: [
      "Supply at most 8 selected prefix aliases and 8 observations in each independent announcement, hijack-labeled and leak-labeled family. Unavailable sources must be empty; completeness is caller-declared for the supplied set.",
      "Use stable non-sensitive alias meanings. Matching is case-sensitive equality only; no CIDR, subprefix containment, ASN-role inference, ASPA or RPKI evaluation occurs. Announcements do not establish event associations.",
      "Unknown event prefix references block negative association findings but not positive witnesses. Missing reference information must be normalized to unknown rather than an assertion of no event.",
      "No raw addresses, prefixes, ASNs, topology, route payloads, identifiers or credentials as dedicated fields. Alias syntax cannot verify anonymization or provenance. Timestamps remain independent observations, without freshness or simultaneity claims.",
      "No provider calls, file reads, account discovery, persistence, route changes, validation probes, escalation or remediation is performed.",
    ], findings,
  }, now);
}
