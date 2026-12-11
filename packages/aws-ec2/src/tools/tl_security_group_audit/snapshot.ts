// Pure matching of supplied ingress-rule observations; no AWS calls or network probe.
import { z } from "zod";
import {
  observationId, epochSeconds, sourceState, pct, compare, snapshotReport, type SnapshotReport,
} from "@hugr-datadog/shared/protocol/snapshot";

export const TOOL = "aws_ec2_ingress_rule_match_snapshot";
const basis = z.literal("supplied_selected_group_ingress_rules_and_ipv4_probes");
const selectionState = z.enum(["complete", "partial"]);
const port = z.number().int().min(0).max(65_535);

function ipv4Number(value: string): number | null {
  const octets = value.split(".");
  if (octets.length !== 4) return null;
  const numbers = octets.map(Number);
  if (numbers.some((octet, index) => !Number.isInteger(octet) || octet < 0 || octet > 255 || String(octet) !== octets[index])) return null;
  return numbers.reduce((total, octet) => total * 256 + octet, 0);
}

function cidrRange(value: string): { start: number; end: number; canonical: string } | null {
  const parts = value.split("/");
  if (parts.length !== 2) return null;
  const address = ipv4Number(parts[0]!);
  const prefix = Number(parts[1]);
  if (address === null || !Number.isInteger(prefix) || prefix < 0 || prefix > 32 || String(prefix) !== parts[1]) return null;
  const size = 2 ** (32 - prefix);
  const start = Math.floor(address / size) * size;
  const canonicalAddress = [24, 16, 8, 0].map(bits => Math.floor(start / 2 ** bits) % 256).join(".");
  return { start, end: start + size, canonical: `${canonicalAddress}/${prefix}` };
}

const ipv4 = z.string().min(7).max(15).refine(value => ipv4Number(value) !== null, "Expected strict dotted-decimal IPv4");
const ipv4Cidr = z.string().min(9).max(18).refine(value => cidrRange(value) !== null, "Expected strict IPv4 CIDR with prefix 0..32");
const source = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("ipv4_cidr"), cidr: ipv4Cidr.nullable() }),
  z.strictObject({ kind: z.literal("ipv6_cidr") }),
  z.strictObject({ kind: z.literal("security_group"), alias: observationId }),
  z.strictObject({ kind: z.literal("prefix_list"), alias: observationId }),
  z.strictObject({ kind: z.literal("unknown") }),
]);
const rule = z.strictObject({
  alias: observationId,
  protocol: z.enum(["tcp", "udp", "all", "other", "unknown"]),
  fromPort: port.nullable(), toPort: port.nullable(), source,
});
const probe = z.strictObject({
  alias: observationId, sourceIpv4: ipv4, protocol: z.enum(["tcp", "udp"]), port,
});
const input = z.strictObject({
  scopeAlias: observationId, capturedAt: epochSeconds, basis, selectionState,
  rulesState: sourceState, rules: z.array(rule).max(12), probes: z.array(probe).max(12),
});
type Input = z.infer<typeof input>;
type Rule = z.infer<typeof rule>;
type Probe = z.infer<typeof probe>;

function validateCollections(value: Pick<Input, "rules" | "probes" | "rulesState">, ctx: z.RefinementCtx): void {
  for (const key of ["rules", "probes"] as const) {
    if (new Set(value[key].map(row => row.alias)).size !== value[key].length) {
      ctx.addIssue({ code: "custom", path: [key], message: `Duplicate ${key} alias` });
    }
  }
  if (value.rulesState === "unavailable" && value.rules.length !== 0) {
    ctx.addIssue({ code: "custom", path: ["rules"], message: "Unavailable rule collection must have no supplied rules" });
  }
  value.rules.forEach((row, index) => {
    if (row.fromPort !== null && row.toPort !== null && row.fromPort > row.toPort) {
      ctx.addIssue({ code: "custom", path: ["rules", index], message: "Known port bounds must be ordered" });
    }
  });
}

export const IngressRuleMatchInput = input.superRefine(validateCollections);
const classification = z.enum(["observed_rule_match", "no_rule_match_in_complete_snapshot", "rule_match_unknown"]);
const ruleFinding = rule.extend({ canonicalCidr: ipv4Cidr.nullable() });
const probeFinding = probe.extend({
  classification,
  matchingRuleAliases: z.array(observationId).max(12),
  unresolvedRuleAliases: z.array(observationId).max(12),
});
type ProbeFinding = z.infer<typeof probeFinding>;
const count = z.number().int().min(0).max(12);
const findingsObject = z.strictObject({
  scopeAlias: observationId, capturedAt: epochSeconds, basis, selectionState,
  rulesState: sourceState,
  rules: z.array(ruleFinding).max(12), probes: z.array(probeFinding).max(12),
  counts: z.strictObject({
    selected: count, suppliedRules: count, matched: count, noMatch: count,
    unknown: count, comparable: count, unresolvedPairs: z.number().int().min(0).max(144),
  }),
  matchSharePercent: z.number().min(0).max(100).nullable(),
  probeResolutionFraction: z.number().min(0).max(1).nullable(),
});
type Findings = z.infer<typeof findingsObject>;
type Match = "match" | "non_match" | "unknown";

function matchSource(value: Rule["source"], address: number | null): Match {
  if (value.kind === "ipv6_cidr") return "non_match";
  if (value.kind !== "ipv4_cidr" || value.cidr === null || address === null) return "unknown";
  const range = cidrRange(value.cidr);
  if (range === null) return "unknown"; // Invalid strings still fail their schema refinement.
  return address >= range.start && address < range.end ? "match" : "non_match";
}

function matchRule(value: Rule, selected: Probe): Match {
  const sourceMatch = matchSource(value.source, ipv4Number(selected.sourceIpv4));
  const protocolMatch: Match = value.protocol === "unknown" ? "unknown"
    : value.protocol === "all" || value.protocol === selected.protocol ? "match" : "non_match";
  let portMatch: Match = "unknown";
  if (value.protocol === "all") portMatch = "match";
  else if (value.protocol === "tcp" || value.protocol === "udp") {
    if ((value.fromPort !== null && selected.port < value.fromPort) || (value.toPort !== null && selected.port > value.toPort)) portMatch = "non_match";
    else if (value.fromPort !== null && value.toPort !== null) portMatch = "match";
  }
  const checks = [sourceMatch, protocolMatch, portMatch];
  if (checks.includes("non_match")) return "non_match";
  return checks.every(check => check === "match") ? "match" : "unknown";
}

function assessProbe(value: Probe, rules: Rule[], rulesState: Input["rulesState"]): ProbeFinding {
  const matchingRuleAliases: string[] = [];
  const unresolvedRuleAliases: string[] = [];
  for (const current of rules) {
    const result = matchRule(current, value);
    if (result === "match") matchingRuleAliases.push(current.alias);
    else if (result === "unknown") unresolvedRuleAliases.push(current.alias);
  }
  matchingRuleAliases.sort(compare);
  unresolvedRuleAliases.sort(compare);
  return {
    alias: value.alias, sourceIpv4: value.sourceIpv4, protocol: value.protocol, port: value.port,
    classification: matchingRuleAliases.length > 0 ? "observed_rule_match"
      : rulesState === "complete" && unresolvedRuleAliases.length === 0 ? "no_rule_match_in_complete_snapshot" : "rule_match_unknown",
    matchingRuleAliases, unresolvedRuleAliases,
  };
}

function countProbes(probes: ProbeFinding[], suppliedRules: number): Findings["counts"] {
  const matched = probes.filter(row => row.classification === "observed_rule_match").length;
  const noMatch = probes.filter(row => row.classification === "no_rule_match_in_complete_snapshot").length;
  return {
    selected: probes.length, suppliedRules, matched, noMatch,
    unknown: probes.length - matched - noMatch, comparable: matched + noMatch,
    unresolvedPairs: probes.reduce((sum, row) => sum + row.unresolvedRuleAliases.length, 0),
  };
}

const sameAliases = (left: string[], right: string[]) => left.length === right.length && left.every((value, index) => value === right[index]);

export const IngressRuleMatchFindings = findingsObject.superRefine((value, ctx) => {
  validateCollections(value, ctx);
  for (const key of ["rules", "probes"] as const) {
    const aliases = value[key].map(row => row.alias);
    if (!sameAliases(aliases, [...aliases].sort(compare))) ctx.addIssue({ code: "custom", path: [key], message: "Findings must use deterministic alias order" });
  }
  value.rules.forEach((row, index) => {
    const expected = row.source.kind === "ipv4_cidr" && row.source.cidr !== null ? cidrRange(row.source.cidr)?.canonical ?? null : null;
    if (row.canonicalCidr !== expected) ctx.addIssue({ code: "custom", path: ["rules", index, "canonicalCidr"], message: "Canonical CIDR must match the supplied source" });
  });
  value.probes.forEach((row, index) => {
    const expected = assessProbe(row, value.rules, value.rulesState);
    if (row.classification !== expected.classification || !sameAliases(row.matchingRuleAliases, expected.matchingRuleAliases) || !sameAliases(row.unresolvedRuleAliases, expected.unresolvedRuleAliases)) {
      ctx.addIssue({ code: "custom", path: ["probes", index], message: "Probe classification and witnesses must match the supplied rules" });
    }
  });
  const expectedCounts = countProbes(value.probes, value.rules.length);
  for (const key of Object.keys(expectedCounts) as Array<keyof Findings["counts"]>) {
    if (value.counts[key] !== expectedCounts[key]) ctx.addIssue({ code: "custom", path: ["counts", key], message: "Count does not reconcile with the findings" });
  }
  const expectedShare = expectedCounts.comparable ? pct(expectedCounts.matched, expectedCounts.comparable) : null;
  const expectedResolution = expectedCounts.selected ? expectedCounts.comparable / expectedCounts.selected : null;
  if (value.matchSharePercent !== expectedShare) ctx.addIssue({ code: "custom", path: ["matchSharePercent"], message: "Share must use comparable probes only" });
  if (value.probeResolutionFraction !== expectedResolution) ctx.addIssue({ code: "custom", path: ["probeResolutionFraction"], message: "Resolution fraction must use selected probes" });
});

export function assessIngressRuleMatch(raw: unknown, now: () => Date = () => new Date()): SnapshotReport<Findings> {
  const supplied = IngressRuleMatchInput.parse(raw);
  const rules = [...supplied.rules].sort((a, b) => compare(a.alias, b.alias)).map(row => ({
    ...row,
    canonicalCidr: row.source.kind === "ipv4_cidr" && row.source.cidr !== null ? cidrRange(row.source.cidr)!.canonical : null,
  }));
  const probes = [...supplied.probes].sort((a, b) => compare(a.alias, b.alias)).map(row => assessProbe(row, rules, supplied.rulesState));
  const counts = countProbes(probes, rules.length);
  const findings = IngressRuleMatchFindings.parse({
    ...supplied, rules, probes, counts,
    matchSharePercent: counts.comparable ? pct(counts.matched, counts.comparable) : null,
    probeResolutionFraction: counts.selected ? counts.comparable / counts.selected : null,
  });
  if (findings.matchSharePercent === null) return { kind: "not_scored", reason: "insufficient_evidence", findings };
  const coverage = findings.probeResolutionFraction!;
  const rulesPartial = supplied.rulesState !== "complete" || counts.unresolvedPairs > 0;
  const selectionPartial = supplied.selectionState === "partial";
  const partial = rulesPartial || selectionPartial;
  return snapshotReport({
    tool: TOOL,
    scope: { scope: supplied.scopeAlias, captured_at: supplied.capturedAt, source: "operator-supplied selected group ingress rules and IPv4 probes" },
    decision: {
      verdict: partial ? "partial_ingress_rule_match_observations" : counts.matched ? "observed_ingress_rule_matches" : "no_selected_ingress_rule_matches",
      headline: `${counts.matched} / ${counts.comparable} comparable selected IPv4 probes match at least one supplied ingress rule.`,
      score: findings.matchSharePercent,
      score_semantics: "Matched / comparable selected IPv4 TCP/UDP probes (%); supplied rule matching, not risk or reachability.",
      confidence: coverage, counts,
      rationale: ["A known witness survives missing evidence. No-match requires a complete rule collection and no unresolved rule; incomplete probe selection does not change that result."],
    },
    sources: [
      { source: "supplied_ingress_rules", status: rulesPartial ? "degraded" : "ok", records: rules.length },
      { source: "supplied_ipv4_probes", status: selectionPartial ? "degraded" : "ok", records: probes.length },
    ],
    degraded: [
      ...(rulesPartial ? [{ source: "supplied_ingress_rules", code: "partial_data" as const, reason: "Rule collection or individual matching evidence is incomplete.", impact: "Known witnesses are retained; unresolved probes are excluded from the score.", confidence_penalty: 1 - coverage }] : []),
      ...(selectionPartial ? [{ source: "supplied_ipv4_probes", code: "partial_data" as const, reason: "Selected probe population is declared partial.", impact: "Results describe only the supplied probes.", confidence_penalty: 0 }] : []),
    ],
    affected: probes.filter(row => row.classification === "observed_rule_match").map(row => row.alias),
    impact: "Matched probe aliases only; actual network reachability and operational impact are not assessed.",
    skillPath: "packages/aws-ec2/src/tools/tl_security_group_audit/MIGRATION.md",
    rules: [
      "Normalize protocol names or numbers into the explicit categories; source markers are operator supplied.",
      "Security-group and prefix-list references are not expanded. IPv6 sources cannot match IPv4 probes.",
      "No attachment, route, traffic, effective-access, risk or remediation inference is made.",
    ],
    findings,
    nextAction: partial ? { action: "Review unresolved rule fields and collection completeness.", why: "Missing observations can leave selected probes unresolved." } : undefined,
  }, now);
}
