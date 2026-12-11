import { describe, expect, it } from "vitest";
import { prepareQualifiedEnvelope } from "@hugr-datadog/shared/protocol";
import { IngressRuleMatchInput, IngressRuleMatchFindings, assessIngressRuleMatch, TOOL } from "./snapshot.js";

const now = () => new Date("2026-01-01T00:00:00Z");
type Protocol = "tcp" | "udp" | "all" | "other" | "unknown";
const rule = (alias: string, protocol: Protocol = "tcp", fromPort: number | null = 443, toPort: number | null = 443, cidr: string | null = "203.0.113.0/24") =>
  ({ alias, protocol, fromPort, toPort, source: { kind: "ipv4_cidr" as const, cidr } });
const probe = (alias: string, sourceIpv4 = "203.0.113.9", protocol: "tcp" | "udp" = "tcp", port = 443) =>
  ({ alias, sourceIpv4, protocol, port });
const base = () => ({
  scopeAlias: "selected_group", capturedAt: 500,
  basis: "supplied_selected_group_ingress_rules_and_ipv4_probes" as const,
  selectionState: "complete" as const, rulesState: "complete" as const,
  rules: [rule("web")], probes: [probe("client")],
});
const mixed = () => ({
  ...base(), selectionState: "partial" as const,
  rules: [
    { alias: "z_reference", protocol: "tcp", fromPort: 443, toPort: 443, source: { kind: "security_group", alias: "caller_group" } },
    rule("b_web", "tcp", 443, 443, "203.0.113.87/24"),
    rule("a_ssh", "tcp", 22, 22, "198.51.100.9/32"),
  ],
  probes: [
    probe("d_unknown", "192.0.2.2"),
    probe("c_no_match", "198.51.100.9", "udp", 22),
    probe("b_web_match", "203.0.113.255"),
    probe("a_ssh_match", "198.51.100.9", "tcp", 22),
  ],
});
const mixedCounts = { selected: 4, suppliedRules: 3, matched: 2, noMatch: 1, unknown: 1, comparable: 3, unresolvedPairs: 2 };
const scored = (raw: unknown = base()) => {
  const result = assessIngressRuleMatch(raw, now);
  if (result.kind !== "validated_candidate") throw Error("Expected scored ingress-rule matching report");
  const checked = prepareQualifiedEnvelope(TOOL, result.envelope, IngressRuleMatchFindings);
  if (!checked.ok) throw Error(checked.reason);
  return result.envelope;
};
const findings = (raw: unknown) => {
  const result = assessIngressRuleMatch(raw, now);
  const value = result.kind === "validated_candidate" ? result.envelope.findings : result.findings;
  expect(IngressRuleMatchFindings.parse(value)).toEqual(value);
  return value;
};

describe("offline supplied ingress rules and selected IPv4 probes", () => {
  it("retains exact witnesses, unresolved reference evidence and a complete-rule non-match under partial probe selection", () => {
    const envelope = scored(mixed());
    expect(envelope.findings).toEqual({
      scopeAlias: "selected_group", capturedAt: 500, basis: "supplied_selected_group_ingress_rules_and_ipv4_probes",
      selectionState: "partial", rulesState: "complete",
      rules: [
        { ...rule("a_ssh", "tcp", 22, 22, "198.51.100.9/32"), canonicalCidr: "198.51.100.9/32" },
        { ...rule("b_web", "tcp", 443, 443, "203.0.113.87/24"), canonicalCidr: "203.0.113.0/24" },
        { alias: "z_reference", protocol: "tcp", fromPort: 443, toPort: 443, source: { kind: "security_group", alias: "caller_group" }, canonicalCidr: null },
      ],
      probes: [
        { ...probe("a_ssh_match", "198.51.100.9", "tcp", 22), classification: "observed_rule_match", matchingRuleAliases: ["a_ssh"], unresolvedRuleAliases: [] },
        { ...probe("b_web_match", "203.0.113.255"), classification: "observed_rule_match", matchingRuleAliases: ["b_web"], unresolvedRuleAliases: ["z_reference"] },
        { ...probe("c_no_match", "198.51.100.9", "udp", 22), classification: "no_rule_match_in_complete_snapshot", matchingRuleAliases: [], unresolvedRuleAliases: [] },
        { ...probe("d_unknown", "192.0.2.2"), classification: "rule_match_unknown", matchingRuleAliases: [], unresolvedRuleAliases: ["z_reference"] },
      ],
      counts: mixedCounts, matchSharePercent: 66.67, probeResolutionFraction: 0.75,
    });
    expect(envelope.decision).toEqual({
      verdict: "partial_ingress_rule_match_observations",
      headline: "2 / 3 comparable selected IPv4 probes match at least one supplied ingress rule.",
      score: 66.67,
      score_semantics: "Matched / comparable selected IPv4 TCP/UDP probes (%); supplied rule matching, not risk or reachability.",
      confidence: 0.75, counts: mixedCounts,
      rationale: ["A known witness survives missing evidence. No-match requires a complete rule collection and no unresolved rule; incomplete probe selection does not change that result."],
    });
    expect(envelope.impact.affected_resources).toEqual(["a_ssh_match", "b_web_match"]);
    expect(envelope.degraded).toHaveLength(2);
  });

  it.each([
    { cidr: "0.0.0.0/0", address: "0.0.0.0", canonical: "0.0.0.0/0", matches: true },
    { cidr: "255.255.255.255/0", address: "255.255.255.255", canonical: "0.0.0.0/0", matches: true },
    { cidr: "255.255.255.255/32", address: "255.255.255.255", canonical: "255.255.255.255/32", matches: true },
    { cidr: "255.255.255.255/32", address: "255.255.255.254", canonical: "255.255.255.255/32", matches: false },
    { cidr: "128.0.0.0/1", address: "255.255.255.255", canonical: "128.0.0.0/1", matches: true },
    { cidr: "128.0.0.0/1", address: "127.255.255.255", canonical: "128.0.0.0/1", matches: false },
    { cidr: "203.0.113.87/24", address: "203.0.113.0", canonical: "203.0.113.0/24", matches: true },
    { cidr: "203.0.113.87/24", address: "203.0.113.255", canonical: "203.0.113.0/24", matches: true },
    { cidr: "203.0.113.87/24", address: "203.0.114.0", canonical: "203.0.113.0/24", matches: false },
    { cidr: "10.0.0.1/31", address: "10.0.0.0", canonical: "10.0.0.0/31", matches: true },
  ])("matches exact unsigned IPv4 membership: $cidr / $address", ({ cidr, address, canonical, matches }) => {
    const envelope = scored({ ...base(), rules: [rule("r", "tcp", 443, 443, cidr)], probes: [probe("p", address)] });
    expect(envelope.findings.rules[0]).toMatchObject({ source: { cidr }, canonicalCidr: canonical });
    expect(envelope.findings.probes[0]).toMatchObject({
      classification: matches ? "observed_rule_match" : "no_rule_match_in_complete_snapshot",
      matchingRuleAliases: matches ? ["r"] : [], unresolvedRuleAliases: [],
    });
    expect(envelope.decision).toMatchObject({ score: matches ? 100 : 0, confidence: 1 });
  });

  it.each([
    { from: 100, to: 200, selected: 99, outcome: "no_rule_match_in_complete_snapshot" },
    { from: 100, to: 200, selected: 100, outcome: "observed_rule_match" },
    { from: 100, to: 200, selected: 200, outcome: "observed_rule_match" },
    { from: 100, to: 200, selected: 201, outcome: "no_rule_match_in_complete_snapshot" },
    { from: 100, to: null, selected: 99, outcome: "no_rule_match_in_complete_snapshot" },
    { from: 100, to: null, selected: 100, outcome: "rule_match_unknown" },
    { from: null, to: 200, selected: 201, outcome: "no_rule_match_in_complete_snapshot" },
    { from: null, to: 200, selected: 200, outcome: "rule_match_unknown" },
    { from: null, to: null, selected: 443, outcome: "rule_match_unknown" },
    { from: 0, to: 65_535, selected: 0, outcome: "observed_rule_match" },
    { from: 0, to: 65_535, selected: 65_535, outcome: "observed_rule_match" },
  ])("preserves inclusive and one-sided TCP/UDP bounds: $from..$to / $selected", ({ from, to, selected, outcome }) => {
    for (const protocol of ["tcp", "udp"] as const) {
      const result = assessIngressRuleMatch({ ...base(), rules: [rule("r", protocol, from, to)], probes: [probe("p", "203.0.113.9", protocol, selected)] }, now);
      const value = result.kind === "validated_candidate" ? result.envelope.findings : result.findings;
      expect(value.probes[0]!.classification).toBe(outcome);
      expect(value.probes[0]!.unresolvedRuleAliases).toEqual(outcome === "rule_match_unknown" ? ["r"] : []);
      expect(result.kind).toBe(outcome === "rule_match_unknown" ? "not_scored" : "validated_candidate");
    }
  });

  it("distinguishes all, other, opposite and unknown protocols without treating unknown as all", () => {
    const value = findings({ ...base(), rules: [
      rule("all", "all", 0, 0), rule("other", "other", null, null),
      rule("opposite", "udp", 443, 443), rule("unknown", "unknown", 0, 0),
    ] });
    expect(value.probes[0]).toMatchObject({ classification: "observed_rule_match", matchingRuleAliases: ["all"], unresolvedRuleAliases: ["unknown"] });
    expect(value.rules.find(row => row.alias === "all")).toMatchObject({ fromPort: 0, toPort: 0 });
    expect(value.counts.unresolvedPairs).toBe(1);
    const onlyUnknown = assessIngressRuleMatch({ ...base(), rules: [rule("unknown", "unknown", 0, 0)] }, now);
    expect(onlyUnknown).toMatchObject({ kind: "not_scored", findings: { matchSharePercent: null, probeResolutionFraction: 0 } });
  });

  it("lets any known exclusion dominate unknown fields without expanding source references", () => {
    const cases = [
      { ...rule("r", "unknown", null, null), source: { kind: "ipv6_cidr" } },
      rule("r", "unknown", null, null, "192.0.2.0/24"),
      { ...rule("r", "udp", null, null), source: { kind: "security_group", alias: "caller" } },
      { ...rule("r", "tcp", 444, null), source: { kind: "prefix_list", alias: "clients" } },
      { ...rule("r", "tcp", null, 442), source: { kind: "unknown" } },
      rule("r", "other", null, null, null),
    ];
    for (const value of cases) {
      const envelope = scored({ ...base(), rules: [value] });
      expect(envelope.findings.probes[0]).toMatchObject({ classification: "no_rule_match_in_complete_snapshot", matchingRuleAliases: [], unresolvedRuleAliases: [] });
      expect(envelope.decision.score).toBe(0);
    }
    for (const source of [
      { kind: "ipv4_cidr", cidr: null }, { kind: "security_group", alias: "caller" },
      { kind: "prefix_list", alias: "clients" }, { kind: "unknown" },
    ]) {
      expect(assessIngressRuleMatch({ ...base(), rules: [{ ...rule("r"), source }] }, now)).toMatchObject({
        kind: "not_scored", findings: { probes: [{ classification: "rule_match_unknown", matchingRuleAliases: [], unresolvedRuleAliases: ["r"] }] },
      });
    }
  });

  it("keeps all positive witnesses and unresolved aliases under partial rule collection", () => {
    const envelope = scored({ ...base(), rulesState: "partial", rules: [
      rule("z_match"), { ...rule("u_unknown"), source: { kind: "prefix_list", alias: "clients" } },
      rule("a_match", "all", null, null, "0.0.0.0/0"),
    ] });
    expect(envelope.findings.probes[0]).toMatchObject({ classification: "observed_rule_match", matchingRuleAliases: ["a_match", "z_match"], unresolvedRuleAliases: ["u_unknown"] });
    expect(envelope.findings.counts).toEqual({ selected: 1, suppliedRules: 3, matched: 1, noMatch: 0, unknown: 0, comparable: 1, unresolvedPairs: 1 });
    expect(envelope.decision).toMatchObject({ verdict: "partial_ingress_rule_match_observations", score: 100, confidence: 1 });
    expect(envelope.degraded[0]!.confidence_penalty).toBe(0);
  });

  it("keeps probe selection completeness separate from rule collection completeness", () => {
    const nonmatching = { ...base(), rules: [rule("r", "udp")] };
    const partialSelection = scored({ ...nonmatching, selectionState: "partial" });
    expect(partialSelection.findings.probes[0]!.classification).toBe("no_rule_match_in_complete_snapshot");
    expect(partialSelection.decision).toMatchObject({ verdict: "partial_ingress_rule_match_observations", score: 0, confidence: 1 });
    const partialRules = assessIngressRuleMatch({ ...nonmatching, rulesState: "partial" }, now);
    expect(partialRules).toMatchObject({ kind: "not_scored", findings: { probes: [{ classification: "rule_match_unknown", unresolvedRuleAliases: [] }], probeResolutionFraction: 0 } });
  });

  it("distinguishes known empty, partial empty and unavailable rule collections", () => {
    const complete = scored({ ...base(), rules: [] });
    expect(complete.decision).toMatchObject({ verdict: "no_selected_ingress_rule_matches", score: 0, confidence: 1 });
    expect(complete.findings.probes[0]).toMatchObject({ classification: "no_rule_match_in_complete_snapshot", matchingRuleAliases: [], unresolvedRuleAliases: [] });
    for (const rulesState of ["partial", "unavailable"] as const) {
      const result = assessIngressRuleMatch({ ...base(), rulesState, rules: [] }, now);
      expect(result).toMatchObject({ kind: "not_scored", reason: "insufficient_evidence", findings: {
        rulesState, rules: [], probes: [{ classification: "rule_match_unknown", matchingRuleAliases: [], unresolvedRuleAliases: [] }],
        counts: { selected: 1, suppliedRules: 0, matched: 0, noMatch: 0, unknown: 1, comparable: 0, unresolvedPairs: 0 },
        matchSharePercent: null, probeResolutionFraction: 0,
      } });
      expect(result).not.toHaveProperty("envelope");
    }
  });

  it("retains a supplied rule inventory and null resolution for an empty probe selection", () => {
    const result = assessIngressRuleMatch({ ...base(), probes: [] }, now);
    expect(result).toEqual({ kind: "not_scored", reason: "insufficient_evidence", findings: {
      ...base(), rules: [{ ...rule("web"), canonicalCidr: "203.0.113.0/24" }], probes: [],
      counts: { selected: 0, suppliedRules: 1, matched: 0, noMatch: 0, unknown: 0, comparable: 0, unresolvedPairs: 0 },
      matchSharePercent: null, probeResolutionFraction: null,
    } });
  });

  it("retains independent exclusions, unknown fields and original CIDRs when every probe is unresolved", () => {
    const input = { ...base(), rulesState: "partial", rules: [
      rule("b_unknown_source", "tcp", 443, 443, null),
      rule("a_excluded", "tcp", 1000, null, "255.255.255.255/0"),
    ], probes: [probe("b_unknown", "255.255.255.255"), probe("a_unobserved_match", "255.255.255.255", "udp", 65_535)] };
    const result = assessIngressRuleMatch(input, now);
    expect(result).toEqual({ kind: "not_scored", reason: "insufficient_evidence", findings: {
      scopeAlias: "selected_group", capturedAt: 500, basis: "supplied_selected_group_ingress_rules_and_ipv4_probes",
      selectionState: "complete", rulesState: "partial",
      rules: [
        { ...rule("a_excluded", "tcp", 1000, null, "255.255.255.255/0"), canonicalCidr: "0.0.0.0/0" },
        { ...rule("b_unknown_source", "tcp", 443, 443, null), canonicalCidr: null },
      ],
      probes: [
        { ...probe("a_unobserved_match", "255.255.255.255", "udp", 65_535), classification: "rule_match_unknown", matchingRuleAliases: [], unresolvedRuleAliases: [] },
        { ...probe("b_unknown", "255.255.255.255"), classification: "rule_match_unknown", matchingRuleAliases: [], unresolvedRuleAliases: ["b_unknown_source"] },
      ],
      counts: { selected: 2, suppliedRules: 2, matched: 0, noMatch: 0, unknown: 2, comparable: 0, unresolvedPairs: 1 },
      matchSharePercent: null, probeResolutionFraction: 0,
    } });
    expect(findings(input)).not.toHaveProperty("score");
  });

  it.each(["01.2.3.4", "1.02.3.4", "1.2.003.4", "1.2.3.04", "256.2.3.4", "1.2.3", "1.2.3.4.5", "1..3.4", "+1.2.3.4", "1e1.2.3.4", " 1.2.3.4", "1.2.3.4 ", "1.2.3.4\n", "::1", "1.2.3.4/32"])("rejects malformed IPv4 %s", address => {
    expect(IngressRuleMatchInput.safeParse({ ...base(), probes: [probe("p", address)] }).success).toBe(false);
    expect(IngressRuleMatchInput.safeParse({ ...base(), rules: [rule("r", "tcp", 443, 443, address + "/32")] }).success).toBe(false);
  });

  it.each(["203.0.113.1", "203.0.113.1/", "203.0.113.1/00", "203.0.113.1/01", "203.0.113.1/032", "203.0.113.1/33", "203.0.113.1/-1", "203.0.113.1/+1", "203.0.113.1/1.5", "203.0.113.1/2e1", "203.0.113.1/ 24", "203.0.113.1/24\n", "203.0.113.1/24/1"])("rejects malformed CIDR %s", cidr => {
    expect(IngressRuleMatchInput.safeParse({ ...base(), rules: [rule("r", "tcp", 443, 443, cidr)] }).success).toBe(false);
    expect(() => assessIngressRuleMatch({ ...base(), rules: [rule("r", "tcp", 443, 443, cidr)] }, now)).toThrow();
  });

  it("rejects duplicate aliases, excessive rows, contradictory availability and raw extra fields", () => {
    const inputs = [
      { ...base(), rules: [rule("r"), rule("r", "udp")] },
      { ...base(), probes: [probe("p"), probe("p", "192.0.2.1")] },
      { ...base(), rules: Array.from({ length: 13 }, (_, index) => rule("r" + index)) },
      { ...base(), probes: Array.from({ length: 13 }, (_, index) => probe("p" + index)) },
      { ...base(), rulesState: "unavailable" },
      { ...base(), accountId: "123456789012" },
      { ...base(), rules: [{ ...rule("r"), GroupId: "sg-raw" }] },
      { ...base(), probes: [{ ...probe("p"), targetAddress: "192.0.2.1" }] },
      { ...base(), rules: [{ ...rule("r"), source: { kind: "ipv6_cidr", cidr: "::/0" } }] },
      { ...base(), rules: [{ ...rule("r"), source: { kind: "security_group", alias: "caller", accountId: "raw" } }] },
      { ...base(), rules: [{ ...rule("r"), source: { kind: "prefix_list" } }] },
      { ...base(), rules: [{ ...rule("r"), source: { kind: "ipv4_cidr" } }] },
    ];
    for (const value of inputs) expect(IngressRuleMatchInput.safeParse(value).success).toBe(false);
  });

  it("requires bounded explicit identifiers, states, protocol, ports, basis and capture time", () => {
    const inputs = [
      { ...base(), scopeAlias: "" }, { ...base(), scopeAlias: "s".repeat(49) },
      { ...base(), capturedAt: 0 }, { ...base(), capturedAt: 1.5 }, { ...base(), capturedAt: 4_102_444_801 },
      { ...base(), basis: undefined }, { ...base(), basis: "live_security_group_inventory" },
      { ...base(), selectionState: "unknown" }, { ...base(), rulesState: "unknown" },
      { ...base(), rules: [{ ...rule("r"), alias: "r/path" }] },
      { ...base(), rules: [{ ...rule("r"), alias: "r".repeat(49) }] },
      { ...base(), rules: [{ ...rule("r"), protocol: "6" }] },
      { ...base(), rules: [{ ...rule("r"), fromPort: undefined }] },
      { ...base(), rules: [{ ...rule("r"), toPort: undefined }] },
      { ...base(), rules: [rule("r", "tcp", 444, 443)] },
      { ...base(), rules: [rule("r", "all", 2, 1)] },
      { ...base(), rules: [rule("r", "tcp", -1, 443)] },
      { ...base(), rules: [rule("r", "tcp", 1.5, 443)] },
      { ...base(), rules: [rule("r", "tcp", 0, 65_536)] },
      { ...base(), rules: [{ ...rule("r"), source: { kind: "prefix_list", alias: "p".repeat(49) } }] },
      { ...base(), probes: [{ ...probe("p"), alias: "p".repeat(49) }] },
      { ...base(), probes: [{ ...probe("p"), protocol: "all" }] },
      { ...base(), probes: [probe("p", "203.0.113.9", "tcp", -1)] },
      { ...base(), probes: [probe("p", "203.0.113.9", "tcp", 65_536)] },
      { ...base(), probes: [probe("p", "203.0.113.9", "tcp", 1.5)] },
    ];
    for (const value of inputs) expect(IngressRuleMatchInput.safeParse(value).success).toBe(false);
    expect(IngressRuleMatchInput.safeParse({ ...base(), capturedAt: 1, rules: [], probes: [] }).success).toBe(true);
    expect(IngressRuleMatchInput.safeParse({ ...base(), capturedAt: 4_102_444_800 }).success).toBe(true);
  });

  it("rejects inconsistent findings, invented witnesses and malformed retained CIDRs without throwing from safeParse", () => {
    const value = scored().findings;
    const variants = [
      { ...value, rawRules: [] },
      { ...value, rules: [{ ...value.rules[0], canonicalCidr: "0.0.0.0/0" }] },
      { ...value, rules: [{ ...value.rules[0], source: { kind: "ipv4_cidr", cidr: "bad" } }] },
      { ...value, probes: [{ ...value.probes[0], classification: "no_rule_match_in_complete_snapshot" }] },
      { ...value, probes: [{ ...value.probes[0], matchingRuleAliases: [] }] },
      { ...value, probes: [{ ...value.probes[0], matchingRuleAliases: ["invented"] }] },
      { ...value, probes: [{ ...value.probes[0], matchingRuleAliases: ["web", "web"] }] },
      { ...value, probes: [{ ...value.probes[0], unresolvedRuleAliases: ["web"] }] },
      { ...value, counts: { ...value.counts, matched: 0 } },
      { ...value, matchSharePercent: 50 }, { ...value, probeResolutionFraction: null },
    ];
    for (const variant of variants) expect(IngressRuleMatchFindings.safeParse(variant).success).toBe(false);
    expect(IngressRuleMatchFindings.safeParse({ ...scored(mixed()).findings, rules: [...scored(mixed()).findings.rules].reverse() }).success).toBe(false);
  });

  it("returns identical envelopes for independent rule and probe permutations without mutating inputs", () => {
    const input = mixed();
    const original = JSON.parse(JSON.stringify(input));
    const expected = scored(input);
    const ruleOrders = [input.rules, [...input.rules].reverse(), [input.rules[1]!, input.rules[2]!, input.rules[0]!]];
    const probeOrders = [input.probes, [...input.probes].reverse(), [...input.probes.slice(2), ...input.probes.slice(0, 2)]];
    for (const rules of ruleOrders) for (const probes of probeOrders) expect(scored({ ...input, rules, probes })).toEqual(expected);
    expect(input).toEqual(original);
  });

  it("does not infer reachability, attachment, cost, onset, history or executable remediation", () => {
    const envelope = scored(mixed());
    expect(envelope.impact.estimated_cost_usd).toBeNull();
    expect(envelope.impact.cost_model).toBeNull();
    expect(envelope.impact.blast_radius).toEqual({ operational_impact_known: false });
    expect(envelope.onset.detected).toBe(false);
    expect(envelope.memory).toMatchObject({ store: "disabled", persisted: false, runs_seen: 0 });
    expect(envelope.join.edges).toEqual([]);
    expect(envelope.next_actions).toHaveLength(1);
    expect(envelope.next_actions[0]).toMatchObject({ command: "", api_call: "", mutating: false });
  });

  it("logs the full maximum-cardinality scored payload before the unchanged 20000-byte gate", () => {
    const rules = Array.from({ length: 12 }, (_, index) => ({
      alias: "r" + String(index).padStart(2, "0") + "r".repeat(45),
      protocol: index === 0 ? "tcp" : "unknown", fromPort: 65_535, toPort: 65_535,
      source: index === 0 ? { kind: "ipv4_cidr", cidr: "255.255.255.255/32" }
        : { kind: "security_group", alias: "g" + String(index).padStart(2, "0") + "g".repeat(45) },
    }));
    const probes = Array.from({ length: 12 }, (_, index) => probe("p" + String(index).padStart(2, "0") + "p".repeat(45), "255.255.255.255", "tcp", 65_535));
    const input = { ...base(), scopeAlias: "s".repeat(48), capturedAt: 4_102_444_800, selectionState: "partial", rulesState: "partial", rules, probes };
    const result = assessIngressRuleMatch(input, now);
    if (result.kind !== "validated_candidate") throw Error("Expected scored maximum payload");
    const bytes = Buffer.byteLength(JSON.stringify(result.envelope), "utf8");
    console.info("HUGR_INGRESS_CAPABILITY_FINDING " + JSON.stringify({
      tool: TOOL, mode: "scored", rules: 12, probes: 12, witnessReferences: 144,
      inputBytes: Buffer.byteLength(JSON.stringify(input), "utf8"), envelopeBytes: bytes,
      providerCalls: 0, providerCallsBasis: "source_reviewed",
    }));
    const checked = prepareQualifiedEnvelope(TOOL, result.envelope, IngressRuleMatchFindings, 20_000);
    if (!checked.ok) throw Error(checked.reason);
    expect(bytes).toBeLessThanOrEqual(20_000);
    expect(checked.utf8Bytes).toBe(bytes);
    expect(result.envelope.findings.counts).toEqual({ selected: 12, suppliedRules: 12, matched: 12, noMatch: 0, unknown: 0, comparable: 12, unresolvedPairs: 132 });
    for (const selected of result.envelope.findings.probes) {
      expect(selected.matchingRuleAliases).toEqual([rules[0]!.alias]);
      expect(selected.unresolvedRuleAliases).toEqual(rules.slice(1).map(row => row.alias));
    }
    expect(result.envelope.impact.affected_resources).toEqual(probes.map(row => row.alias));
    expect(result).toEqual(assessIngressRuleMatch({ ...input, rules: [...rules].reverse(), probes: [...probes].reverse() }, now));
    expect(result.envelope.findings).not.toHaveProperty("truncated");
  });

  it("logs all 144 unresolved witness references before the unchanged unscored payload gate", () => {
    const rules = Array.from({ length: 12 }, (_, index) => ({
      alias: "r" + String(index).padStart(2, "0") + "r".repeat(45), protocol: "unknown", fromPort: 65_535, toPort: 65_535,
      source: { kind: "security_group", alias: "g" + String(index).padStart(2, "0") + "g".repeat(45) },
    }));
    const probes = Array.from({ length: 12 }, (_, index) => probe("p" + String(index).padStart(2, "0") + "p".repeat(45), "255.255.255.255", "tcp", 65_535));
    const input = { ...base(), scopeAlias: "s".repeat(48), capturedAt: 4_102_444_800, rules, probes };
    const result = assessIngressRuleMatch(input, now);
    if (result.kind !== "not_scored") throw Error("Expected unscored maximum payload");
    const record = { protocol: "hugr/unscored/1", tool: TOOL, error: "insufficient_evidence", findings: result.findings };
    const bytes = Buffer.byteLength(JSON.stringify(record), "utf8");
    console.info("HUGR_INGRESS_CAPABILITY_FINDING " + JSON.stringify({
      tool: TOOL, mode: "unscored", rules: 12, probes: 12, witnessReferences: 144,
      inputBytes: Buffer.byteLength(JSON.stringify(input), "utf8"), unscoredBytes: bytes,
      providerCalls: 0, providerCallsBasis: "source_reviewed",
    }));
    expect(bytes).toBeLessThanOrEqual(20_000);
    expect(IngressRuleMatchFindings.parse(JSON.parse(JSON.stringify(record.findings)))).toEqual(result.findings);
    expect(result.findings.counts).toEqual({ selected: 12, suppliedRules: 12, matched: 0, noMatch: 0, unknown: 12, comparable: 0, unresolvedPairs: 144 });
    expect(result.findings).toMatchObject({ matchSharePercent: null, probeResolutionFraction: 0 });
    for (const selected of result.findings.probes) {
      expect(selected.matchingRuleAliases).toEqual([]);
      expect(selected.unresolvedRuleAliases).toEqual(rules.map(row => row.alias));
    }
    expect(result).toEqual(assessIngressRuleMatch({ ...input, rules: [...rules].reverse(), probes: [...probes].reverse() }, now));
    expect(result).not.toHaveProperty("envelope");
  });
});
