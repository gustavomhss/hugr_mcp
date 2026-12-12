import { describe, expect, it } from "vitest";
import { prepareQualifiedEnvelope } from "@hugr-datadog/shared/protocol";
import {
  TOOL, NetworkAddressMembershipInput, NetworkAddressMembershipFindings, assessNetworkAddressMembership,
} from "./snapshot.js";

const now = () => new Date("2026-01-01T00:00:00Z");
const base = () => ({
  scopeAlias: "sample", capturedAt: 1000, basis: "supplied_ipv4_network_membership", family: "ipv4",
  configuration: { state: "complete", reportedStatus: "pending" },
  addresses: { state: "complete", records: [
    { alias: "c", address: null }, { alias: "b", address: "198.51.100.1" }, { alias: "a", address: "192.0.2.7" },
  ] },
  ranges: { state: "complete", records: [
    { alias: "b", cidr: "203.0.113.0/24" }, { alias: "a", cidr: "192.0.2.99/24" },
  ] },
});
const expected = () => ({
  scopeAlias: "sample", capturedAt: 1000, basis: "supplied_ipv4_network_membership", family: "ipv4",
  configuration: { state: "complete", reportedStatus: "pending" },
  addresses: { state: "complete", records: [
    { alias: "a", address: "192.0.2.7", matchedRangeIndexes: [0], nonmatchingRangeIndexes: [1], unknownRangeIndexes: [], comparison: "member", reason: "observed_match" },
    { alias: "b", address: "198.51.100.1", matchedRangeIndexes: [], nonmatchingRangeIndexes: [0, 1], unknownRangeIndexes: [], comparison: "nonmember", reason: "complete_no_match" },
    { alias: "c", address: null, matchedRangeIndexes: [], nonmatchingRangeIndexes: [], unknownRangeIndexes: [0, 1], comparison: "unknown", reason: "address_unknown" },
  ] },
  ranges: { state: "complete", records: [
    { alias: "a", cidr: "192.0.2.99/24", normalizedCidr: "192.0.2.0/24", networkAddress: "192.0.2.0", lastAddress: "192.0.2.255", prefixLength: 24, hostBitsPresent: true, matchingAddressIndexes: [0], nonmatchingAddressIndexes: [1], unknownAddressIndexes: [2] },
    { alias: "b", cidr: "203.0.113.0/24", normalizedCidr: "203.0.113.0/24", networkAddress: "203.0.113.0", lastAddress: "203.0.113.255", prefixLength: 24, hostBitsPresent: false, matchingAddressIndexes: [], nonmatchingAddressIndexes: [0, 1], unknownAddressIndexes: [2] },
  ] },
  summary: {
    selectedAddresses: 3, knownAddresses: 2, unknownAddresses: 1, selectedRanges: 2, knownRanges: 2, unknownRanges: 0,
    comparableAddresses: 2, members: 1, nonmembers: 1, unresolvedAddresses: 1, matchedPairs: 1, nonmatchingPairs: 3, unknownPairs: 2,
  },
  membershipSharePercent: 50, comparisonCoverage: 2 / 3, dataQuality: "partial",
});

function scored(raw: unknown = base()) {
  const result = assessNetworkAddressMembership(raw, now);
  if (result.kind !== "validated_candidate") throw Error("Expected scored membership observations");
  const checked = prepareQualifiedEnvelope(TOOL, result.envelope, NetworkAddressMembershipFindings);
  if (!checked.ok) throw Error(checked.reason);
  return result.envelope;
}
function findings(raw: unknown) {
  const result = assessNetworkAddressMembership(raw, now);
  return result.kind === "not_scored" ? result.findings : result.envelope.findings;
}
function single(address: string | null, range: string | null) {
  return { ...base(), addresses: { state: "complete", records: [{ alias: "address", address }] }, ranges: { state: "complete", records: [{ alias: "range", cidr: range }] } };
}

describe("offline IPv4 address membership", () => {
  it("retains complete hand-calculated observations, normalized bounds and both witness directions", () => {
    const envelope = scored();
    expect(envelope.findings).toEqual(expected());
    expect(envelope.decision.score).toBe(50);
    expect(envelope.decision.confidence).toBe(2 / 3);
    expect(envelope.decision.verdict).toBe("partial_ipv4_membership_observations");
    expect(envelope.impact.affected_resources).toEqual([]);
    expect(envelope.next_actions).toEqual([]);
  });

  it("preserves a positive witness in partial ranges while declining to assert a negative", () => {
    const input = base();
    input.ranges.state = "partial";
    const e = scored(input);
    expect(e.findings.addresses.records.map(r => [r.comparison, r.reason])).toEqual([
      ["member", "observed_match"], ["unknown", "ranges_incomplete"], ["unknown", "address_unknown"],
    ]);
    expect(e.findings.summary).toEqual({ ...expected().summary, comparableAddresses: 1, nonmembers: 0, unresolvedAddresses: 2 });
    expect(e.decision.score).toBe(100);
    expect(e.decision.confidence).toBe(1 / 3);
  });

  it("preserves unmatched and unknown pairs even when one known witness resolves membership", () => {
    const input = base();
    input.ranges.records.push({ alias: "c", cidr: null as unknown as string });
    const e = scored(input);
    expect(e.findings.addresses.records.map(r => [r.comparison, r.reason, r.unknownRangeIndexes])).toEqual([
      ["member", "observed_match", [2]], ["unknown", "unknown_range", [2]], ["unknown", "address_unknown", [0, 1, 2]],
    ]);
    expect(e.findings.summary).toEqual({ ...expected().summary, selectedRanges: 3, unknownRanges: 1, comparableAddresses: 1, nonmembers: 0, unresolvedAddresses: 2, unknownPairs: 5 });
    expect(e.findings.ranges.records[2]).toEqual({ alias: "c", cidr: null, normalizedCidr: null, networkAddress: null, lastAddress: null, prefixLength: null, hostBitsPresent: null, matchingAddressIndexes: [], nonmatchingAddressIndexes: [], unknownAddressIndexes: [0, 1, 2] });
  });

  it("retains full unscored evidence when an incomplete range selection has no positive witnesses", () => {
    const input = base();
    input.ranges = { state: "partial", records: [{ alias: "b", cidr: "203.0.113.0/24" }, { alias: "a", cidr: null as unknown as string }] };
    const result = assessNetworkAddressMembership(input, now);
    expect(result.kind).toBe("not_scored");
    if (result.kind !== "not_scored") throw Error("Expected unscored evidence");
    const f = expected();
    f.ranges.state = "partial";
    f.addresses.records = [
      { alias: "a", address: "192.0.2.7", matchedRangeIndexes: [], nonmatchingRangeIndexes: [1], unknownRangeIndexes: [0], comparison: "unknown", reason: "ranges_incomplete" },
      { alias: "b", address: "198.51.100.1", matchedRangeIndexes: [], nonmatchingRangeIndexes: [1], unknownRangeIndexes: [0], comparison: "unknown", reason: "ranges_incomplete" },
      { alias: "c", address: null, matchedRangeIndexes: [], nonmatchingRangeIndexes: [], unknownRangeIndexes: [0, 1], comparison: "unknown", reason: "address_unknown" },
    ];
    f.ranges.records[0] = { alias: "a", cidr: null, normalizedCidr: null, networkAddress: null, lastAddress: null, prefixLength: null, hostBitsPresent: null, matchingAddressIndexes: [], nonmatchingAddressIndexes: [], unknownAddressIndexes: [0, 1, 2] } as unknown as typeof f.ranges.records[0];
    f.summary = { ...f.summary, knownRanges: 1, unknownRanges: 1, comparableAddresses: 0, members: 0, nonmembers: 0, unresolvedAddresses: 3, matchedPairs: 0, nonmatchingPairs: 2, unknownPairs: 4 };
    f.membershipSharePercent = null as unknown as number;
    f.comparisonCoverage = 0;
    expect(result.findings).toEqual(f);
    expect(NetworkAddressMembershipFindings.safeParse(f).success).toBe(true);
  });

  it.each(["complete", "partial", "unavailable"])("distinguishes %s empty ranges", state => {
    const input = { ...base(), ranges: { state, records: [] } };
    const result = assessNetworkAddressMembership(input, now);
    const f = findings(input);
    if (state === "complete") {
      expect(result.kind).toBe("validated_candidate");
      expect(f.membershipSharePercent).toBe(0);
      expect(f.comparisonCoverage).toBe(2 / 3);
      expect(f.addresses.records.map(r => r.reason)).toEqual(["complete_no_match", "complete_no_match", "address_unknown"]);
    } else {
      expect(result.kind).toBe("not_scored");
      expect(f.membershipSharePercent).toBeNull();
      expect(f.comparisonCoverage).toBe(0);
      expect(f.addresses.records.map(r => r.reason)).toEqual([state === "partial" ? "ranges_incomplete" : "ranges_unavailable", state === "partial" ? "ranges_incomplete" : "ranges_unavailable", "address_unknown"]);
    }
    expect(f.ranges).toEqual({ state, records: [] });
    expect(f.summary.matchedPairs + f.summary.nonmatchingPairs + f.summary.unknownPairs).toBe(0);
  });

  it.each(["complete", "partial", "unavailable"])("retains %s empty address selections and all unused ranges", state => {
    const input = { ...base(), addresses: { state, records: [] } };
    const result = assessNetworkAddressMembership(input, now);
    expect(result.kind).toBe("not_scored");
    const f = findings(input);
    expect(f.comparisonCoverage).toBeNull();
    expect(f.membershipSharePercent).toBeNull();
    expect(f.ranges.records).toHaveLength(2);
    expect(f.ranges.records.map(r => [r.matchingAddressIndexes, r.nonmatchingAddressIndexes, r.unknownAddressIndexes])).toEqual([[[], [], []], [[], [], []]]);
    expect(f.addresses.state).toBe(state);
    expect(f.dataQuality).toBe(state === "complete" ? "complete" : "partial");
  });

  it("preserves all-unavailable versus complete-empty evidence without manufacturing a zero score", () => {
    const unavailable = { ...base(), configuration: { state: "unavailable", reportedStatus: "unknown" }, addresses: { state: "unavailable", records: [] }, ranges: { state: "unavailable", records: [] } };
    expect(findings(unavailable).dataQuality).toBe("unavailable");
    expect(assessNetworkAddressMembership(unavailable, now).kind).toBe("not_scored");
    const empty = { ...unavailable, configuration: { state: "complete", reportedStatus: "not_applied" }, addresses: { state: "complete", records: [] }, ranges: { state: "complete", records: [] } };
    expect(findings(empty).dataQuality).toBe("complete");
    expect(findings(empty).comparisonCoverage).toBeNull();
    expect(assessNetworkAddressMembership(empty, now).kind).toBe("not_scored");
  });

  it("keeps configuration independent from membership and exposes its unknown status", () => {
    for (const status of ["applied", "not_applied", "pending", "other", "unknown"]) {
      const input = single("192.0.2.7", "192.0.2.0/24");
      input.configuration.reportedStatus = status;
      const e = scored(input);
      expect(e.decision.score).toBe(100);
      expect(e.decision.confidence).toBe(1);
      expect(e.findings.configuration.reportedStatus).toBe(status);
      expect(e.findings.dataQuality).toBe(status === "unknown" ? "partial" : "complete");
    }
    const e = scored({ ...single("192.0.2.7", "192.0.2.0/24"), configuration: { state: "unavailable", reportedStatus: "unknown" } });
    expect(e.findings.dataQuality).toBe("partial");
    expect(e.decision.confidence).toBe(1);
    expect(e.join.sources[0]).toEqual({ source: "supplied_network_configuration", status: "degraded", records: 0 });
  });

  it("does not reduce a determinate row to unknown solely because the address selection is partial", () => {
    const input = single("192.0.2.7", "203.0.113.0/24");
    input.addresses.state = "partial";
    const e = scored(input);
    expect(e.decision.score).toBe(0);
    expect(e.decision.confidence).toBe(1);
    expect(e.findings.dataQuality).toBe("partial");
    expect(e.findings.addresses.records[0]?.comparison).toBe("nonmember");
  });

  it.each([
    ["192.0.2.7/0", "0.0.0.0", "255.255.255.255", "0.0.0.0", "255.255.255.255", null],
    ["128.9.8.7/1", "128.0.0.0", "255.255.255.255", "128.0.0.0", "255.255.255.255", "127.255.255.255"],
    ["192.6.7.8/8", "192.0.0.0", "192.255.255.255", "192.0.0.0", "192.255.255.255", "193.0.0.0"],
    ["192.0.7.8/16", "192.0.0.0", "192.0.255.255", "192.0.0.0", "192.0.255.255", "192.1.0.0"],
    ["192.0.2.7/24", "192.0.2.0", "192.0.2.255", "192.0.2.0", "192.0.2.255", "192.0.3.0"],
    ["192.0.2.7/31", "192.0.2.6", "192.0.2.7", "192.0.2.6", "192.0.2.7", "192.0.2.8"],
    ["192.0.2.7/32", "192.0.2.7", "192.0.2.7", "192.0.2.7", "192.0.2.7", "192.0.2.6"],
  ])("uses exact inclusive unsigned bounds for %s", (range, network, last, low, high, outside) => {
    for (const address of [low, high]) {
      const f = scored(single(address!, range!)).findings;
      expect(f.addresses.records[0]?.comparison).toBe("member");
      expect(f.ranges.records[0]?.networkAddress).toBe(network);
      expect(f.ranges.records[0]?.lastAddress).toBe(last);
    }
    if (outside !== null) expect(scored(single(outside!, range!)).findings.addresses.records[0]?.comparison).toBe("nonmember");
  });

  it("retains multiple matching networks and duplicate values with distinct aliases", () => {
    const input = {
      ...base(),
      addresses: { state: "complete", records: [{ alias: "b", address: "192.0.2.7" }, { alias: "a", address: "192.0.2.7" }] },
      ranges: { state: "complete", records: [{ alias: "c", cidr: "192.0.2.7/32" }, { alias: "b", cidr: "192.0.2.0/24" }, { alias: "a", cidr: "192.0.2.0/24" }] },
    };
    const f = scored(input).findings;
    expect(f.addresses.records.map(r => r.matchedRangeIndexes)).toEqual([[0, 1, 2], [0, 1, 2]]);
    expect(f.ranges.records.map(r => r.matchingAddressIndexes)).toEqual([[0, 1], [0, 1], [0, 1]]);
    expect(f.summary.matchedPairs).toBe(6);
    expect(f.summary.members).toBe(2);
    expect(f.membershipSharePercent).toBe(100);
  });

  it("rejects noncanonical or malformed IPv4 rather than repairing it", () => {
    for (const value of ["", "1", "127.1", "1.2.3", "1.2.3.4.5", "256.0.0.1", "1.2.-3.4", "01.2.3.4", "1.2.3.04", "1.2.3.4junk", "1.2.3.4\n", " 1.2.3.4", "1.2.3.4 ", "1.2.+3.4", "0x7f.0.0.1", "1.2.3.4/32", "::1", "::ffff:192.0.2.1", "example.invalid", "1.2.3.４", "1.2.3.4\u0000"]) {
      expect(NetworkAddressMembershipInput.safeParse(single(value, "192.0.2.0/24")).success, value).toBe(false);
    }
    for (const value of [0, true, undefined, {}, ["192.0.2.1"]]) expect(NetworkAddressMembershipInput.safeParse(single(value as string, "192.0.2.0/24")).success).toBe(false);
    for (const value of ["0.0.0.0", "255.255.255.255", "1.2.3.4", null]) expect(NetworkAddressMembershipInput.safeParse(single(value, "0.0.0.0/0")).success).toBe(true);
  });

  it("requires a canonical CIDR prefix while retaining valid supplied host bits", () => {
    for (const value of ["192.0.2.0", "192.0.2.0/", "192.0.2.0/00", "192.0.2.0/024", "192.0.2.0/+24", "192.0.2.0/-1", "192.0.2.0/33", "192.0.2.0/24.0", "192.0.2.0/2e1", "192.0.2.0/0x18", "192.0.2.0/24junk", "192.0.2.0/24\n", "192.0.2.0/ 24", "192.0.2.0/24/1", "192.0.002.0/24", "2001:db8::/32", "::ffff:192.0.2.0/120"]) {
      expect(NetworkAddressMembershipInput.safeParse(single("192.0.2.1", value)).success, value).toBe(false);
    }
    const f = scored(single("255.255.255.255", "255.255.255.255/0")).findings;
    expect(f.ranges.records[0]).toMatchObject({ cidr: "255.255.255.255/0", normalizedCidr: "0.0.0.0/0", networkAddress: "0.0.0.0", lastAddress: "255.255.255.255", prefixLength: 0, hostBitsPresent: true });
  });

  it("rejects unsupported fields, omitted values, invalid states, aliases and scalar bounds", () => {
    const input = base();
    for (const invalid of [
      { ...input, basis: "live_network" }, { ...input, family: "ipv6" }, { ...input, family: undefined },
      { ...input, capturedAt: 0 }, { ...input, capturedAt: 4_102_444_801 }, { ...input, capturedAt: 1.5 }, { ...input, capturedAt: "1000" },
      { ...input, configuration: { state: "complete", reportedStatus: undefined } }, { ...input, configuration: { state: "failed", reportedStatus: "unknown" } },
      { ...input, configuration: { state: "complete", reportedStatus: "enforced" } },
      { ...input, addresses: { state: "complete", records: [{ alias: "a" }] } }, { ...input, ranges: { state: "complete", records: [{ alias: "a" }] } },
      { ...input, addresses: { state: "unknown", records: [] } }, { ...input, ranges: { state: "unknown", records: [] } },
    ]) expect(NetworkAddressMembershipInput.safeParse(invalid).success).toBe(false);
    for (const alias of ["", "x".repeat(49), "a b", "a.b", "a/b", "á", "a\n"]) {
      expect(NetworkAddressMembershipInput.safeParse({ ...input, scopeAlias: alias }).success).toBe(false);
      expect(NetworkAddressMembershipInput.safeParse({ ...input, addresses: { state: "complete", records: [{ alias, address: null }] } }).success).toBe(false);
      expect(NetworkAddressMembershipInput.safeParse({ ...input, ranges: { state: "complete", records: [{ alias, cidr: null }] } }).success).toBe(false);
    }
    for (const extra of ["credential", "token", "project_ref", "banReason", "accessAllowed", "command", "url"]) {
      expect(NetworkAddressMembershipInput.safeParse({ ...input, [extra]: "unused" }).success).toBe(false);
      expect(NetworkAddressMembershipInput.safeParse({ ...input, configuration: { ...input.configuration, [extra]: "unused" } }).success).toBe(false);
      expect(NetworkAddressMembershipInput.safeParse({ ...input, addresses: { state: "complete", records: [{ alias: "a", address: null, [extra]: "unused" }] } }).success).toBe(false);
      expect(NetworkAddressMembershipInput.safeParse({ ...input, ranges: { state: "complete", records: [{ alias: "a", cidr: null, [extra]: "unused" }] } }).success).toBe(false);
    }
    expect(NetworkAddressMembershipInput.safeParse({ ...input, capturedAt: 1 }).success).toBe(true);
    expect(NetworkAddressMembershipInput.safeParse({ ...input, capturedAt: 4_102_444_800 }).success).toBe(true);
  });

  it("rejects impossible unavailable evidence, duplicate aliases and oversized inputs", () => {
    const input = base();
    for (const invalid of [
      { ...input, configuration: { state: "unavailable", reportedStatus: "applied" } },
      { ...input, addresses: { ...input.addresses, state: "unavailable" } },
      { ...input, ranges: { ...input.ranges, state: "unavailable" } },
      { ...input, addresses: { state: "complete", records: [{ alias: "same", address: null }, { alias: "same", address: "192.0.2.7" }] } },
      { ...input, ranges: { state: "complete", records: [{ alias: "same", cidr: null }, { alias: "same", cidr: "192.0.2.0/24" }] } },
      { ...input, addresses: { state: "complete", records: Array.from({ length: 13 }, (_, i) => ({ alias: "a" + i, address: null })) } },
      { ...input, ranges: { state: "complete", records: Array.from({ length: 9 }, (_, i) => ({ alias: "r" + i, cidr: null })) } },
    ]) expect(NetworkAddressMembershipInput.safeParse(invalid).success).toBe(false);
  });

  it("rejects forged witness, network normalization, arithmetic, source and canonical-order findings", () => {
    const f = expected();
    const invalid = [
      { ...f, summary: { ...f.summary, members: 2 } }, { ...f, summary: { ...f.summary, nonmatchingPairs: 2 } },
      { ...f, membershipSharePercent: 100 }, { ...f, comparisonCoverage: 1 }, { ...f, dataQuality: "complete" },
      { ...f, addresses: { ...f.addresses, records: [...f.addresses.records].reverse() } },
      { ...f, ranges: { ...f.ranges, records: [...f.ranges.records].reverse() } },
      { ...f, ranges: { ...f.ranges, state: "partial" } },
      { ...f, addresses: { ...f.addresses, state: "unavailable" } }, { ...f, unexpected: true },
    ];
    for (const [key, value] of Object.entries({ matchedRangeIndexes: [0, 0], nonmatchingRangeIndexes: [], unknownRangeIndexes: [1], comparison: "nonmember", reason: "address_unknown" })) {
      const changed = structuredClone(f);
      Object.assign(changed.addresses.records[0]!, { [key]: value });
      invalid.push(changed);
    }
    for (const [key, value] of Object.entries({ normalizedCidr: "192.0.2.99/24", networkAddress: "192.0.2.1", lastAddress: "192.0.3.0", prefixLength: 25, hostBitsPresent: false, matchingAddressIndexes: [1], nonmatchingAddressIndexes: [], unknownAddressIndexes: [] })) {
      const changed = structuredClone(f);
      Object.assign(changed.ranges.records[0]!, { [key]: value });
      invalid.push(changed);
    }
    for (const value of invalid) expect(NetworkAddressMembershipFindings.safeParse(value).success).toBe(false);
  });

  it("is deterministic across permutations, preserves input, and separates reporting time from observations", () => {
    const input = base();
    const serialized = JSON.stringify(input);
    const envelope = scored(input);
    const reversed = { ...input, addresses: { ...input.addresses, records: [...input.addresses.records].reverse() }, ranges: { ...input.ranges, records: [...input.ranges.records].reverse() } };
    expect(scored(reversed)).toEqual(envelope);
    expect(JSON.stringify(input)).toBe(serialized);
    const later = assessNetworkAddressMembership(input, () => new Date("2030-01-01T00:00:00Z"));
    if (later.kind !== "validated_candidate") throw Error("Expected scored result");
    expect(later.envelope.findings).toEqual(envelope.findings);
    expect(later.envelope.decision).toEqual(envelope.decision);
    expect(later.envelope.generated_at).not.toBe(envelope.generated_at);
  });

  it("retains all maximum-sized observations and all 96 pair witnesses in scored and unscored records", () => {
    const alias = (prefix: string, i: number) => prefix + String(i).padStart(2, "0") + "x".repeat(45);
    const dense = {
      ...base(), scopeAlias: "s".repeat(48), capturedAt: 4_102_444_800,
      addresses: { state: "partial", records: Array.from({ length: 12 }, (_, i) => ({ alias: alias("a", i), address: "255.255.255.255" })) },
      ranges: { state: "partial", records: Array.from({ length: 8 }, (_, i) => ({ alias: alias("r", i), cidr: "255.255.255.255/0" })) },
    };
    const sparse = { ...dense, ranges: { state: "complete", records: dense.ranges.records.map(r => ({ ...r, cidr: "192.168.255.255/32" })) } };
    const mixed = {
      ...dense,
      configuration: { state: "unavailable", reportedStatus: "unknown" },
      addresses: { state: "partial", records: dense.addresses.records.map((r, i) => ({ ...r, address: i < 4 ? r.address : i < 8 ? "192.168.255.255" : null })) },
      ranges: { state: "partial", records: dense.ranges.records.map((r, i) => ({ ...r, cidr: i < 3 ? "255.255.255.255/32" : i < 6 ? "192.168.255.255/32" : null })) },
    };
    const envelopes = [dense, sparse, mixed].map(raw => scored(raw));
    const sizes = envelopes.map(e => Buffer.byteLength(JSON.stringify(e), "utf8"));
    for (const e of envelopes) {
      expect(e.findings.addresses.records).toHaveLength(12);
      expect(e.findings.ranges.records).toHaveLength(8);
      expect(e.findings.summary.matchedPairs + e.findings.summary.nonmatchingPairs + e.findings.summary.unknownPairs).toBe(96);
    }
    expect(envelopes[0]!.findings.summary.matchedPairs).toBe(96);
    expect(envelopes[1]!.findings.summary.nonmatchingPairs).toBe(96);
    expect(envelopes[2]!.findings.summary).toEqual({ selectedAddresses: 12, knownAddresses: 8, unknownAddresses: 4, selectedRanges: 8, knownRanges: 6, unknownRanges: 2, comparableAddresses: 8, members: 8, nonmembers: 0, unresolvedAddresses: 4, matchedPairs: 24, nonmatchingPairs: 24, unknownPairs: 48 });
    const unknown = { ...mixed, addresses: { state: "partial", records: mixed.addresses.records.map(r => ({ ...r, address: null })) } };
    const result = assessNetworkAddressMembership(unknown, now);
    if (result.kind !== "not_scored") throw Error("Expected unscored result");
    const unscoredRecord = { protocol: "hugr/unscored/1", tool: TOOL, error: "insufficient_evidence", findings: result.findings };
    const unscoredBytes = Buffer.byteLength(JSON.stringify(unscoredRecord), "utf8");
    expect(result.findings.addresses.records).toHaveLength(12);
    expect(result.findings.ranges.records).toHaveLength(8);
    expect(result.findings.summary.unknownPairs).toBe(96);
    for (const size of [...sizes, unscoredBytes]) expect(size).toBeLessThan(20_000);
    console.info("HUGR_NETWORK_ADDRESS_MEMBERSHIP_BOUND " + JSON.stringify({
      tool: TOOL, addresses: 12, ranges: 8, pairs: 96, aliasLength: 48,
      inputBytes: Buffer.byteLength(JSON.stringify(mixed), "utf8"), denseBytes: sizes[0], sparseBytes: sizes[1], mixedBytes: sizes[2], unscoredBytes,
      providerCalls: 0, providerCallBasis: "source_review_only",
    }));
  });
});
