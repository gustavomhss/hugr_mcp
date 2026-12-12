// Pure, bounded IPv4 membership arithmetic over operator-supplied observations.
// No provider access, network probe, credential handling or operational change.
import { z } from "zod";
import {
  observationId, epochSeconds, sourceState, pct, compare, snapshotReport,
  type SnapshotReport,
} from "@hugr-datadog/shared/protocol/snapshot";

export const TOOL = "supabase_network_address_membership_snapshot";

function parseIPv4(value: string): number | null {
  if (value.length < 7 || value.length > 15) return null;
  const parts = value.split(".");
  if (parts.length !== 4) return null;
  let total = 0;
  for (const part of parts) {
    const n = Number(part);
    if (!/^(0|[1-9][0-9]{0,2})$/.test(part) || String(n) !== part || n > 255) return null;
    total = total * 256 + n;
  }
  return total;
}

function ipv4Text(value: number): string {
  return [24, 16, 8, 0].map(bits => Math.floor(value / 2 ** bits) % 256).join(".");
}

function parseCidr(value: string): { first: number; last: number; prefix: number; hostBits: boolean } | null {
  const parts = value.split("/");
  if (parts.length !== 2) return null;
  const address = parseIPv4(parts[0]!);
  const prefix = Number(parts[1]);
  if (address === null || !Number.isInteger(prefix) || prefix < 0 || prefix > 32 || String(prefix) !== parts[1]) return null;
  const size = 2 ** (32 - prefix);
  const first = Math.floor(address / size) * size;
  return { first, last: first + size - 1, prefix, hostBits: address !== first };
}

const ipv4 = z.string().min(7).max(15).refine(v => parseIPv4(v) !== null, "Expected strict dotted-decimal IPv4 without leading zeros");
const cidr = z.string().min(9).max(18).refine(v => parseCidr(v) !== null, "Expected strict IPv4/prefix CIDR with prefix 0 through 32");
const configuration = z.strictObject({
  state: sourceState,
  reportedStatus: z.enum(["applied", "not_applied", "pending", "other", "unknown"]),
});
const addressObservation = z.strictObject({ alias: observationId, address: ipv4.nullable() });
const rangeObservation = z.strictObject({ alias: observationId, cidr: cidr.nullable() });
const inputShape = {
  scopeAlias: observationId,
  capturedAt: epochSeconds,
  basis: z.literal("supplied_ipv4_network_membership"),
  family: z.literal("ipv4"),
  configuration,
  addresses: z.strictObject({ state: sourceState, records: z.array(addressObservation).max(12) }),
  ranges: z.strictObject({ state: sourceState, records: z.array(rangeObservation).max(8) }),
};

export const NetworkAddressMembershipInput = z.strictObject(inputShape).superRefine((s, ctx) => {
  if (s.configuration.state === "unavailable" && s.configuration.reportedStatus !== "unknown") {
    ctx.addIssue({ code: "custom", path: ["configuration"], message: "Unavailable configuration must retain unknown status" });
  }
  for (const family of ["addresses", "ranges"] as const) {
    const source = s[family];
    if (source.state === "unavailable" && source.records.length !== 0) {
      ctx.addIssue({ code: "custom", path: [family, "records"], message: "Unavailable source cannot carry observations" });
    }
    if (new Set(source.records.map(r => r.alias)).size !== source.records.length) {
      ctx.addIssue({ code: "custom", path: [family, "records"], message: "Duplicate alias in source" });
    }
  }
});
type Input = z.infer<typeof NetworkAddressMembershipInput>;

const addressIndex = z.number().int().min(0).max(11);
const rangeIndex = z.number().int().min(0).max(7);
const addressResult = addressObservation.extend({
  matchedRangeIndexes: z.array(rangeIndex).max(8),
  nonmatchingRangeIndexes: z.array(rangeIndex).max(8),
  unknownRangeIndexes: z.array(rangeIndex).max(8),
  comparison: z.enum(["member", "nonmember", "unknown"]),
  reason: z.enum(["address_unknown", "observed_match", "complete_no_match", "ranges_unavailable", "ranges_incomplete", "unknown_range"]),
});
const rangeResult = rangeObservation.extend({
  normalizedCidr: cidr.nullable(),
  networkAddress: ipv4.nullable(),
  lastAddress: ipv4.nullable(),
  prefixLength: z.number().int().min(0).max(32).nullable(),
  hostBitsPresent: z.boolean().nullable(),
  matchingAddressIndexes: z.array(addressIndex).max(12),
  nonmatchingAddressIndexes: z.array(addressIndex).max(12),
  unknownAddressIndexes: z.array(addressIndex).max(12),
});
const count = z.number().int().min(0).max(12);
const pairCount = z.number().int().min(0).max(96);
const findingsShape = z.strictObject({
  ...inputShape,
  addresses: z.strictObject({ state: sourceState, records: z.array(addressResult).max(12) }),
  ranges: z.strictObject({ state: sourceState, records: z.array(rangeResult).max(8) }),
  summary: z.strictObject({
    selectedAddresses: count, knownAddresses: count, unknownAddresses: count,
    selectedRanges: count, knownRanges: count, unknownRanges: count,
    comparableAddresses: count, members: count, nonmembers: count, unresolvedAddresses: count,
    matchedPairs: pairCount, nonmatchingPairs: pairCount, unknownPairs: pairCount,
  }),
  membershipSharePercent: z.number().min(0).max(100).nullable(),
  comparisonCoverage: z.number().min(0).max(1).nullable(),
  dataQuality: sourceState,
});
type Findings = z.infer<typeof findingsShape>;

function derive(s: Input): Findings {
  const selectedAddresses = [...s.addresses.records].sort((a, b) => compare(a.alias, b.alias));
  const selectedRanges = [...s.ranges.records].sort((a, b) => compare(a.alias, b.alias));
  const numericRanges = selectedRanges.map(r => r.cidr === null ? null : parseCidr(r.cidr)!);
  const addresses = selectedAddresses.map(r => {
    const address = r.address === null ? null : parseIPv4(r.address)!;
    const matchedRangeIndexes: number[] = [];
    const nonmatchingRangeIndexes: number[] = [];
    const unknownRangeIndexes: number[] = [];
    numericRanges.forEach((range, index) => {
      if (address === null || range === null) unknownRangeIndexes.push(index);
      else if (address >= range.first && address <= range.last) matchedRangeIndexes.push(index);
      else nonmatchingRangeIndexes.push(index);
    });
    let comparison: "member" | "nonmember" | "unknown";
    let reason: z.infer<typeof addressResult>["reason"];
    if (address === null) { comparison = "unknown"; reason = "address_unknown"; }
    else if (matchedRangeIndexes.length > 0) { comparison = "member"; reason = "observed_match"; }
    else if (s.ranges.state === "complete" && unknownRangeIndexes.length === 0) { comparison = "nonmember"; reason = "complete_no_match"; }
    else {
      comparison = "unknown";
      reason = s.ranges.state === "unavailable" ? "ranges_unavailable"
        : s.ranges.state === "partial" ? "ranges_incomplete" : "unknown_range";
    }
    return { ...r, matchedRangeIndexes, nonmatchingRangeIndexes, unknownRangeIndexes, comparison, reason };
  });
  const ranges = selectedRanges.map((r, rangeIndex) => {
    const numeric = numericRanges[rangeIndex]!;
    const matchingAddressIndexes: number[] = [];
    const nonmatchingAddressIndexes: number[] = [];
    const unknownAddressIndexes: number[] = [];
    addresses.forEach((address, addressIndex) => {
      if (address.matchedRangeIndexes.includes(rangeIndex)) matchingAddressIndexes.push(addressIndex);
      else if (address.nonmatchingRangeIndexes.includes(rangeIndex)) nonmatchingAddressIndexes.push(addressIndex);
      else unknownAddressIndexes.push(addressIndex);
    });
    return {
      ...r,
      normalizedCidr: numeric === null ? null : ipv4Text(numeric.first) + "/" + numeric.prefix,
      networkAddress: numeric === null ? null : ipv4Text(numeric.first),
      lastAddress: numeric === null ? null : ipv4Text(numeric.last),
      prefixLength: numeric === null ? null : numeric.prefix,
      hostBitsPresent: numeric === null ? null : numeric.hostBits,
      matchingAddressIndexes, nonmatchingAddressIndexes, unknownAddressIndexes,
    };
  });
  const knownAddresses = addresses.filter(r => r.address !== null).length;
  const knownRanges = ranges.filter(r => r.cidr !== null).length;
  const members = addresses.filter(r => r.comparison === "member").length;
  const nonmembers = addresses.filter(r => r.comparison === "nonmember").length;
  const comparableAddresses = members + nonmembers;
  const summary = {
    selectedAddresses: addresses.length, knownAddresses, unknownAddresses: addresses.length - knownAddresses,
    selectedRanges: ranges.length, knownRanges, unknownRanges: ranges.length - knownRanges,
    comparableAddresses, members, nonmembers, unresolvedAddresses: addresses.length - comparableAddresses,
    matchedPairs: addresses.reduce((total, r) => total + r.matchedRangeIndexes.length, 0),
    nonmatchingPairs: addresses.reduce((total, r) => total + r.nonmatchingRangeIndexes.length, 0),
    unknownPairs: addresses.reduce((total, r) => total + r.unknownRangeIndexes.length, 0),
  };
  const allUnavailable = s.configuration.state === "unavailable" && s.addresses.state === "unavailable" && s.ranges.state === "unavailable";
  const complete = s.configuration.state === "complete" && s.configuration.reportedStatus !== "unknown"
    && s.addresses.state === "complete" && knownAddresses === addresses.length
    && s.ranges.state === "complete" && knownRanges === ranges.length;
  return {
    ...s,
    addresses: { state: s.addresses.state, records: addresses },
    ranges: { state: s.ranges.state, records: ranges },
    summary,
    membershipSharePercent: comparableAddresses === 0 ? null : pct(members, comparableAddresses),
    comparisonCoverage: addresses.length === 0 ? null : comparableAddresses / addresses.length,
    dataQuality: allUnavailable ? "unavailable" : complete ? "complete" : "partial",
  };
}

export const NetworkAddressMembershipFindings = findingsShape.superRefine((f, ctx) => {
  const parsed = NetworkAddressMembershipInput.safeParse({
    scopeAlias: f.scopeAlias, capturedAt: f.capturedAt, basis: f.basis, family: f.family,
    configuration: f.configuration,
    addresses: { state: f.addresses.state, records: f.addresses.records.map(({ alias, address }) => ({ alias, address })) },
    ranges: { state: f.ranges.state, records: f.ranges.records.map(({ alias, cidr }) => ({ alias, cidr })) },
  });
  if (!parsed.success || JSON.stringify(f) !== JSON.stringify(derive(parsed.data))) {
    ctx.addIssue({ code: "custom", message: "Findings must preserve canonical observations, exact IPv4 bounds, all pair witnesses and their derived membership arithmetic" });
  }
});

export function assessNetworkAddressMembership(raw: unknown, now: () => Date = () => new Date()): SnapshotReport<Findings> {
  const s = NetworkAddressMembershipInput.parse(raw);
  const findings = NetworkAddressMembershipFindings.parse(derive(s));
  if (findings.membershipSharePercent === null) return { kind: "not_scored", reason: "insufficient_evidence", findings };
  const coverage = findings.comparisonCoverage!;
  const partial = findings.dataQuality !== "complete";
  return snapshotReport({
    tool: TOOL,
    scope: { scope: s.scopeAlias, captured_at: s.capturedAt, source: "supplied IPv4 address, CIDR and independent configuration observations" },
    decision: {
      verdict: partial ? "partial_ipv4_membership_observations" : "observed_ipv4_membership",
      headline: findings.summary.members + " / " + findings.summary.comparableAddresses + " comparable supplied addresses belong to at least one supplied IPv4 range.",
      score: findings.membershipSharePercent,
      score_semantics: "Addresses with observed range membership / supplied addresses with determinate membership (%). Mathematical inclusion only; not threat, misconfiguration, reachability or effective access.",
      confidence: coverage,
      counts: findings.summary,
      rationale: [
        "A positive pair is an observed witness even in a partial range selection. Nonmembership requires a known address and a caller-declared complete range selection with every range known.",
        "All supplied pair witnesses are retained in both directions. Null addresses or CIDRs are unknown, and complete-empty ranges differ from partial-empty or unavailable ranges.",
        "Configuration status is independent context. Confidence measures determinate membership / supplied address records; it does not estimate correctness, source authenticity or project-wide completeness.",
      ],
    },
    sources: [
      { source: "supplied_network_configuration", status: s.configuration.state === "complete" && s.configuration.reportedStatus !== "unknown" ? "ok" : "degraded", records: s.configuration.state === "unavailable" ? 0 : 1 },
      { source: "supplied_ipv4_addresses", status: s.addresses.state === "complete" && findings.summary.unknownAddresses === 0 ? "ok" : "degraded", records: s.addresses.records.length },
      { source: "supplied_ipv4_ranges", status: s.ranges.state === "complete" && findings.summary.unknownRanges === 0 ? "ok" : "degraded", records: s.ranges.records.length },
    ],
    degraded: partial ? [{
      source: "supplied_ipv4_network_membership", code: "partial_data",
      reason: "Incomplete sources or unknown address, range or configuration observations remain explicit.",
      impact: "The membership share covers only determinate supplied addresses. No omitted ranges, enforcement semantics or network outcome is inferred.",
      confidence_penalty: 1 - coverage,
    }] : [],
    affected: [],
    impact: "IPv4 set membership only. Observed overlap does not establish an active ban, access allowance, conflicting policy, compromise, exposure, threat or cleanup eligibility.",
    skillPath: "packages/supabase/src/tools/tl_network_threat_view/MIGRATION.md",
    rules: [
      "Supply up to 12 selected IPv4 address observations and 8 CIDR observations, plus independent normalized configuration status. Completeness is declared by the caller for the selected source.",
      "Use dotted-decimal IPv4 with exactly four octets and no leading zeros. CIDRs require an explicit prefix 0 through 32; original host bits are retained while arithmetic uses normalized network bounds.",
      "IPv6, IPv4-mapped IPv6, hostnames, address discovery, endpoint probing and effective-access evaluation are outside this contract.",
      "An empty complete range list is an empty observed set, not an assertion that the service allows all connections. Unknown addresses remain unresolved even for that empty set.",
      "All observations and pair witnesses remain available in scored and complete unscored findings. No provider request, credential lookup, persistence, network scan or remediation is performed.",
    ],
    findings,
  }, now);
}
