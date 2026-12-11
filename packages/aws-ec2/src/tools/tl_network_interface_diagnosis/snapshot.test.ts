import { describe, expect, it } from "vitest";
import { prepareQualifiedEnvelope } from "@hugr-datadog/shared/protocol";
import {
  InterfaceRelationshipInput, InterfaceRelationshipFindings, assessInterfaceRelationship, TOOL,
  type InterfaceRelationshipInputValue,
} from "./snapshot.js";

const now = () => new Date("2026-01-01T00:00:00Z");
const base = (): InterfaceRelationshipInputValue => ({
  scopeAlias: "selected_scope", capturedAt: 500,
  basis: "supplied_selected_interface_relationship_expectations",
  selectionState: "complete", interfacesState: "complete",
  interfaces: [
    { alias: "interface_a", vpcAlias: "vpc_a", subnetAlias: "subnet_a", attachmentState: "attached", instanceAlias: "instance_a" },
    { alias: "interface_b", vpcAlias: "vpc_a", subnetAlias: "subnet_b", attachmentState: "attached", instanceAlias: "instance_b" },
    { alias: "interface_c", vpcAlias: null, subnetAlias: null, attachmentState: "unknown", instanceAlias: null },
  ],
  checks: [
    { alias: "a_vpc", leftAlias: "interface_a", rightAlias: "interface_b", dimension: "vpc", expectedRelation: "same" },
    { alias: "b_subnet", leftAlias: "interface_a", rightAlias: "interface_b", dimension: "subnet", expectedRelation: "same" },
    { alias: "c_instance", leftAlias: "interface_a", rightAlias: "interface_c", dimension: "attached_instance", expectedRelation: "different" },
  ],
});

function findings(raw: unknown = base()) {
  const report = assessInterfaceRelationship(raw, now);
  return report.kind === "not_scored" ? report.findings : report.envelope.findings;
}

function scored(raw: unknown = base()) {
  const report = assessInterfaceRelationship(raw, now);
  if (report.kind !== "validated_candidate") throw Error("Expected scored relationship report");
  const checked = prepareQualifiedEnvelope(TOOL, report.envelope, InterfaceRelationshipFindings);
  if (!checked.ok) throw Error(checked.reason);
  return report.envelope;
}

describe("offline selected interface relationship expectations", () => {
  it("joins supplied observations to expectations and excludes inconclusive checks from the score", () => {
    const envelope = scored();
    const input = base();
    expect(envelope.findings).toEqual({
      ...input,
      checks: [
        { ...input.checks[0], leftObservation: "supplied", rightObservation: "supplied", observedRelation: "same", classification: "matches_expectation", reason: "known_alias_comparison" },
        { ...input.checks[1], leftObservation: "supplied", rightObservation: "supplied", observedRelation: "different", classification: "differs_from_expectation", reason: "known_alias_comparison" },
        { ...input.checks[2], leftObservation: "supplied", rightObservation: "supplied", observedRelation: "unknown", classification: "inconclusive", reason: "missing_relation_attribute" },
      ],
      counts: { selectedInterfaces: 3, selectedChecks: 3, matched: 1, mismatched: 1, inconclusive: 1, notApplicable: 0, comparable: 2 },
      mismatchSharePercent: 50, comparisonFraction: 2 / 3,
    });
    expect(envelope.decision).toMatchObject({ score: 50, confidence: 2 / 3, verdict: "partial_interface_relationship_observations" });
    expect(envelope.impact.affected_resources).toEqual(["interface_a", "interface_b"]);
  });

  it.each([
    ["vpc", "same", "same", "matches_expectation", 0],
    ["vpc", "different", "same", "differs_from_expectation", 100],
    ["subnet", "different", "different", "matches_expectation", 0],
    ["subnet", "same", "different", "differs_from_expectation", 100],
    ["attached_instance", "different", "different", "matches_expectation", 0],
    ["attached_instance", "same", "different", "differs_from_expectation", 100],
  ] as const)("compares %s against expected %s independently", (dimension, expectedRelation, observedRelation, classification, score) => {
    const input = base();
    input.checks = [{ ...input.checks[0]!, dimension, expectedRelation }];
    const envelope = scored(input);
    expect(envelope.findings.checks[0]).toMatchObject({ dimension, expectedRelation, observedRelation, classification });
    expect(envelope.decision).toMatchObject({ score, confidence: 1, verdict: score === 0 ? "selected_interface_relationships_match" : "interface_relationship_mismatches" });
    expect(envelope.degraded).toEqual([]);
  });

  it("compares attached endpoints with the same instance without deriving network reachability", () => {
    const input = base();
    input.interfaces[1]!.instanceAlias = "instance_a";
    input.checks = [{ ...input.checks[0]!, dimension: "attached_instance", expectedRelation: "same" }];
    const envelope = scored(input);
    expect(envelope.findings.checks[0]).toMatchObject({ observedRelation: "same", classification: "matches_expectation" });
    expect(envelope.impact.blast_radius).toEqual({ operational_impact_known: false });
    expect(envelope.join.edges).toEqual([]);
    expect(envelope.impact.estimated_cost_usd).toBeNull();
    expect(envelope.onset.detected).toBe(false);
    expect(envelope.memory.persisted).toBe(false);
  });

  it("preserves VPC and subnet divergence as independent checks rather than inferred topology", () => {
    const input = base();
    input.interfaces[1]!.vpcAlias = "vpc_b";
    input.interfaces[1]!.subnetAlias = "subnet_a";
    input.checks = input.checks.slice(0, 2);
    expect(findings(input).checks.map(row => [row.dimension, row.observedRelation, row.classification])).toEqual([
      ["vpc", "different", "differs_from_expectation"],
      ["subnet", "same", "matches_expectation"],
    ]);
    expect(scored(input).skill.rules).toContain("Comparisons do not validate topology consistency, routes, security groups, traffic, source/destination checks or effective access.");
  });

  it("does not treat missing dimension attributes as either equality or difference", () => {
    for (const dimension of ["vpc", "subnet", "attached_instance"] as const) {
      const input = base();
      input.checks = [{ ...input.checks[2]!, dimension, expectedRelation: "same" }];
      const report = assessInterfaceRelationship(input, now);
      expect(report.kind).toBe("not_scored");
      expect(findings(input).checks[0]).toMatchObject({ observedRelation: "unknown", classification: "inconclusive", reason: "missing_relation_attribute" });
      expect(findings(input).mismatchSharePercent).toBeNull();
    }
  });

  it("keeps all observations and expectations when no check supports a score", () => {
    const input = base();
    input.checks = [input.checks[2]!];
    const report = assessInterfaceRelationship(input, now);
    expect(report.kind).toBe("not_scored");
    if (report.kind !== "not_scored") throw Error("Expected retained unscored relationships");
    expect(report).not.toHaveProperty("envelope");
    expect(report.findings).toEqual({
      ...input,
      checks: [{ ...input.checks[0], leftObservation: "supplied", rightObservation: "supplied", observedRelation: "unknown", classification: "inconclusive", reason: "missing_relation_attribute" }],
      counts: { selectedInterfaces: 3, selectedChecks: 1, matched: 0, mismatched: 0, inconclusive: 1, notApplicable: 0, comparable: 0 },
      mismatchSharePercent: null, comparisonFraction: 0,
    });
    expect(InterfaceRelationshipFindings.parse(JSON.parse(JSON.stringify(report.findings)))).toEqual(report.findings);
  });

  it("keeps a known detached endpoint distinct from unknown attachment and from a shared null instance", () => {
    const input = base();
    input.interfaces[0]!.attachmentState = "detached";
    input.interfaces[0]!.instanceAlias = null;
    input.checks = [{ ...input.checks[2]!, expectedRelation: "same" }];
    const report = assessInterfaceRelationship(input, now);
    expect(report.kind).toBe("not_scored");
    expect(findings(input).checks[0]).toMatchObject({ observedRelation: "not_applicable", classification: "not_applicable", reason: "known_detached_endpoint" });
    expect(findings(input).counts).toMatchObject({ comparable: 0, notApplicable: 1, inconclusive: 0 });
    input.interfaces[2]!.attachmentState = "detached";
    expect(findings(input).checks[0]!.observedRelation).toBe("not_applicable");
  });

  it("retains a detached witness even when the other endpoint is not supplied", () => {
    const input = base();
    input.interfaces[0]!.attachmentState = "detached";
    input.interfaces[0]!.instanceAlias = null;
    input.interfaces = input.interfaces.slice(0, 2);
    input.checks = [input.checks[2]!];
    expect(findings(input).checks[0]).toMatchObject({ leftObservation: "supplied", rightObservation: "not_in_complete_snapshot", classification: "not_applicable", reason: "known_detached_endpoint" });
  });

  it("retains the distinction between absent selected aliases and incomplete observations", () => {
    const input = base();
    input.interfaces = input.interfaces.slice(0, 1);
    input.checks = [input.checks[0]!];
    const complete = findings(input);
    const partial = findings({ ...input, interfacesState: "partial" });
    const unavailable = findings({ ...input, interfacesState: "unavailable", interfaces: [] });
    expect(complete.checks[0]).toMatchObject({ leftObservation: "supplied", rightObservation: "not_in_complete_snapshot", classification: "inconclusive", reason: "missing_interface_observation" });
    expect(partial.checks[0]).toMatchObject({ leftObservation: "supplied", rightObservation: "not_supplied" });
    expect(unavailable.checks[0]).toMatchObject({ leftObservation: "not_supplied", rightObservation: "not_supplied" });
    expect(complete.mismatchSharePercent).toBeNull();
    expect(partial.mismatchSharePercent).toBeNull();
    expect(unavailable.mismatchSharePercent).toBeNull();
  });

  it("distinguishes a known empty snapshot, unavailable collection and zero selected checks", () => {
    const input = base();
    const complete = findings({ ...input, interfaces: [] });
    const unavailable = findings({ ...input, interfacesState: "unavailable", interfaces: [] });
    expect(complete.interfacesState).toBe("complete");
    expect(unavailable.interfacesState).toBe("unavailable");
    expect(complete.checks.every(row => row.leftObservation === "not_in_complete_snapshot")).toBe(true);
    expect(unavailable.checks.every(row => row.leftObservation === "not_supplied")).toBe(true);
    const noChecks = findings({ ...input, checks: [] });
    expect(noChecks.interfaces).toEqual(input.interfaces);
    expect(noChecks.counts).toEqual({ selectedInterfaces: 3, selectedChecks: 0, matched: 0, mismatched: 0, inconclusive: 0, notApplicable: 0, comparable: 0 });
    expect(noChecks.comparisonFraction).toBeNull();
    expect(noChecks.mismatchSharePercent).toBeNull();
  });

  it("marks partial declared selections while retaining independently known comparisons", () => {
    const input = base();
    input.checks = [input.checks[0]!];
    for (const changed of [{ selectionState: "partial" }, { interfacesState: "partial" }]) {
      const envelope = scored({ ...input, ...changed });
      expect(envelope.decision).toMatchObject({ score: 0, confidence: 1, verdict: "partial_interface_relationship_observations" });
      expect(envelope.degraded).toHaveLength(1);
      expect(envelope.degraded[0]!.confidence_penalty).toBe(0);
    }
  });

  it("rounds the mismatch share only and counts each distinct pair and dimension once", () => {
    const input = base();
    input.checks[2] = { ...input.checks[2]!, rightAlias: "interface_b", expectedRelation: "different" };
    const envelope = scored(input);
    expect(envelope.findings.counts).toMatchObject({ comparable: 3, mismatched: 1, matched: 2 });
    expect(envelope.decision.score).toBe(33.33);
    expect(envelope.decision.confidence).toBe(1);
  });

  it("returns deterministic full envelopes without mutating input or duplicating affected interfaces", () => {
    const input = base();
    input.checks[0]!.expectedRelation = "different";
    const saved = structuredClone(input);
    const expected = scored(input);
    expect(scored({ ...input, interfaces: [...input.interfaces].reverse(), checks: [...input.checks].reverse() })).toEqual(expected);
    expect(input).toEqual(saved);
    expect(expected.impact.affected_resources).toEqual(["interface_a", "interface_b"]);
    expect(expected.impact.affected_count).toBe(2);
    expect(expected.next_actions[0]).toMatchObject({ command: "", api_call: "", mutating: false });
  });

  it("rejects duplicate aliases, duplicate reversed pair dimensions and self-comparisons", () => {
    const input = base();
    const first = input.checks[0]!;
    for (const invalid of [
      { ...input, interfaces: [input.interfaces[0], input.interfaces[0]] },
      { ...input, checks: [first, { ...input.checks[1], alias: first.alias }] },
      { ...input, checks: [first, { ...first, alias: "other", leftAlias: first.rightAlias, rightAlias: first.leftAlias, expectedRelation: "different" }] },
      { ...input, checks: [{ ...first, rightAlias: first.leftAlias }] },
    ]) expect(InterfaceRelationshipInput.safeParse(invalid).success).toBe(false);
  });

  it("rejects inconsistent attachment observations and unavailable collections with rows", () => {
    const input = base();
    for (const row of [
      { ...input.interfaces[0], instanceAlias: null },
      { ...input.interfaces[0], attachmentState: "detached" },
      { ...input.interfaces[0], attachmentState: "unknown" },
    ]) expect(InterfaceRelationshipInput.safeParse({ ...input, interfaces: [row] }).success).toBe(false);
    expect(InterfaceRelationshipInput.safeParse({ ...input, interfacesState: "unavailable" }).success).toBe(false);
  });

  it("rejects raw provider fields, malformed aliases, unsupported states and omitted explicit nulls", () => {
    const input = base();
    for (const invalid of [
      { ...input, accountId: "123456789012" },
      { ...input, scopeAlias: "scope/raw" },
      { ...input, capturedAt: 0 },
      { ...input, capturedAt: 1.5 },
      { ...input, capturedAt: 4_102_444_801 },
      { ...input, basis: "live_inventory" },
      { ...input, interfacesState: "unknown" },
      { ...input, interfaces: [{ ...input.interfaces[0], publicIp: "203.0.113.1" }] },
      { ...input, interfaces: [{ ...input.interfaces[0], alias: "arn:aws:ec2:raw" }] },
      { ...input, interfaces: [{ ...input.interfaces[0], vpcAlias: "v".repeat(49) }] },
      { ...input, interfaces: [{ ...input.interfaces[0], subnetAlias: undefined }] },
      { ...input, checks: [{ ...input.checks[0], dimension: "reachability" }] },
      { ...input, checks: [{ ...input.checks[0], expectedRelation: "reachable" }] },
    ]) {
      expect(InterfaceRelationshipInput.safeParse(invalid).success).toBe(false);
      expect(() => assessInterfaceRelationship(invalid, now)).toThrow();
    }
  });

  it("enforces both collection bounds", () => {
    const input = base();
    expect(InterfaceRelationshipInput.safeParse({ ...input, interfaces: Array.from({ length: 17 }, (_, i) => ({ ...input.interfaces[0], alias: `i_${i}` })) }).success).toBe(false);
    expect(InterfaceRelationshipInput.safeParse({ ...input, checks: Array.from({ length: 25 }, (_, i) => ({ ...input.checks[0], alias: `check_${i}`, rightAlias: `other_${i}` })) }).success).toBe(false);
  });

  it("rejects fabricated findings, witnesses, totals, ratios and ordering", () => {
    const value = findings();
    for (const invalid of [
      { ...value, rawInventory: [] },
      { ...value, interfaces: [...value.interfaces].reverse() },
      { ...value, checks: [...value.checks].reverse() },
      { ...value, checks: [{ ...value.checks[0], classification: "differs_from_expectation" }, ...value.checks.slice(1)] },
      { ...value, checks: [{ ...value.checks[0], leftObservation: "not_supplied" }, ...value.checks.slice(1)] },
      { ...value, checks: [{ ...value.checks[0], reason: "missing_relation_attribute" }, ...value.checks.slice(1)] },
      { ...value, counts: { ...value.counts, comparable: 3 } },
      { ...value, counts: { ...value.counts, selectedInterfaces: 0 } },
      { ...value, mismatchSharePercent: 0 },
      { ...value, comparisonFraction: 1 },
    ]) expect(InterfaceRelationshipFindings.safeParse(invalid).success).toBe(false);
  });

  it("retains maximum-length bounded scored and unscored selections under 20,000 UTF-8 bytes", () => {
    const long = (prefix: string, index: number) => `${prefix}${String(index).padStart(2, "0")}${"x".repeat(45)}`;
    const interfaces = Array.from({ length: 16 }, (_, i) => ({
      alias: long("i", i), vpcAlias: long("v", i), subnetAlias: long("s", i),
      attachmentState: "attached" as const, instanceAlias: long("a", i),
    }));
    const checks: InterfaceRelationshipInputValue["checks"] = [];
    for (let left = 0; left < 16 && checks.length < 24; left++) {
      for (let right = left + 1; right < 16 && checks.length < 24; right++) {
        checks.push({ alias: long("c", checks.length), leftAlias: interfaces[left]!.alias, rightAlias: interfaces[right]!.alias, dimension: "attached_instance", expectedRelation: "same" });
      }
    }
    const input = { ...base(), scopeAlias: "s".repeat(48), capturedAt: 4_102_444_800, selectionState: "partial", interfacesState: "partial", interfaces, checks };
    const envelope = scored(input);
    const checked = prepareQualifiedEnvelope(TOOL, envelope, InterfaceRelationshipFindings, 20_000);
    if (!checked.ok) throw Error(checked.reason);
    expect(checked.utf8Bytes).toBeLessThan(20_000);
    expect(envelope.findings.interfaces).toEqual(interfaces);
    expect(envelope.findings.checks).toHaveLength(24);
    expect(envelope.findings.counts).toMatchObject({ selectedInterfaces: 16, selectedChecks: 24, mismatched: 24, comparable: 24 });
    const unscored = assessInterfaceRelationship({ ...input, interfaces: interfaces.map(row => ({ ...row, attachmentState: "unknown", instanceAlias: null })) }, now);
    expect(unscored.kind).toBe("not_scored");
    if (unscored.kind !== "not_scored") throw Error("Expected unscored maximum fixture");
    const unscoredBytes = Buffer.byteLength(JSON.stringify({ protocol: "hugr/unscored/1", tool: TOOL, error: "insufficient_evidence", findings: unscored.findings }));
    expect(unscored.findings.interfaces).toHaveLength(16);
    expect(unscored.findings.checks).toHaveLength(24);
    expect(unscoredBytes).toBeLessThan(20_000);
    // Keep all 16 affected endpoints while maximizing absent-endpoint witness
    // strings and the longer expected relation in the remaining 16 checks.
    const missingChecks = Array.from({ length: 24 }, (_, index) => ({
      alias: long("c", index),
      leftAlias: index < 8 ? interfaces[index * 2]!.alias : long("l", index),
      rightAlias: index < 8 ? interfaces[index * 2 + 1]!.alias : long("r", index),
      dimension: "attached_instance" as const,
      expectedRelation: index < 8 ? "same" as const : "different" as const,
    }));
    const withMissing = scored({ ...input, interfacesState: "complete", checks: missingChecks });
    const missingChecked = prepareQualifiedEnvelope(TOOL, withMissing, InterfaceRelationshipFindings, 20_000);
    if (!missingChecked.ok) throw Error(missingChecked.reason);
    expect(withMissing.impact.affected_resources).toHaveLength(16);
    expect(withMissing.findings.counts).toMatchObject({ comparable: 8, inconclusive: 16 });
    expect(missingChecked.utf8Bytes).toBeLessThan(20_000);
    console.info("HUGR_INTERFACE_RELATIONSHIP_BOUND " + JSON.stringify({ tool: TOOL, selectedInterfaces: 16, selectedChecks: 24, envelopeBytes: checked.utf8Bytes, missingWitnessEnvelopeBytes: missingChecked.utf8Bytes, unscoredBytes }));
  });
});
