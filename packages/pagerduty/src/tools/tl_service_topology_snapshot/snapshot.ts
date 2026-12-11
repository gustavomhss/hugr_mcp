// Bounded offline reverse reachability over supplied anonymous service aliases.
// No provider client, credentials, real service discovery or operational action.
import { z } from "zod";
import {
  observationId, epochSeconds, sourceState, pct, compare, snapshotReport, type SnapshotReport,
} from "@hugr-datadog/shared/protocol/snapshot";

export const TOOL = "pd_dependency_reachability_snapshot";
const nodeCount = z.number().int().min(0).max(24);
const aliases = z.array(observationId).max(24);
const service = z.strictObject({
  alias: observationId,
  state: sourceState,
  dependsOn: aliases,
});

export const DependencyReachabilityInput = z.strictObject({
  scopeAlias: observationId,
  capturedAt: epochSeconds,
  selectionState: z.enum(["complete", "partial"]),
  basis: z.literal("supplied_selected_service_dependencies"),
  focusAliases: z.array(observationId).min(1).max(4),
  services: z.array(service).min(1).max(24),
}).superRefine((s, ctx) => {
  const selected = new Set(s.services.map(r => r.alias));
  if (selected.size !== s.services.length) {
    ctx.addIssue({ code: "custom", message: "Duplicate selected service alias" });
  }
  if (new Set(s.focusAliases).size !== s.focusAliases.length) {
    ctx.addIssue({ code: "custom", message: "Duplicate focus alias" });
  }
  if (s.focusAliases.some(alias => !selected.has(alias))) {
    ctx.addIssue({ code: "custom", message: "Every focus must be a selected service" });
  }
  for (const r of s.services) {
    if (new Set(r.dependsOn).size !== r.dependsOn.length) {
      ctx.addIssue({ code: "custom", message: "Duplicate dependency alias" });
    }
    if (r.dependsOn.some(alias => !selected.has(alias))) {
      ctx.addIssue({ code: "custom", message: "Every dependency must be a selected service" });
    }
    if (r.state === "unavailable" && r.dependsOn.length > 0) {
      ctx.addIssue({ code: "custom", message: "Unavailable dependency lists must be empty" });
    }
  }
  if (s.services.reduce((n, r) => n + r.dependsOn.length, 0) > 64) {
    ctx.addIssue({ code: "custom", message: "At most 64 total directed dependency edges" });
  }
});

export const DependencyReachabilityFindings = z.strictObject({
  scopeAlias: observationId,
  capturedAt: epochSeconds,
  basis: DependencyReachabilityInput.shape.basis,
  selectionState: DependencyReachabilityInput.shape.selectionState,
  focusAliases: DependencyReachabilityInput.shape.focusAliases,
  services: DependencyReachabilityInput.shape.services,
  directDependents: aliases,
  // All non-focus nodes with a path of one or more edges; includes direct dependents.
  transitiveDependents: aliases,
  withoutObservedPath: aliases,
  cycleComponents: z.array(z.array(observationId).min(1).max(24)).max(24),
  coverage: z.strictObject({
    state: z.enum(["complete", "partial"]),
    completeDependencyListFraction: z.number().min(0).max(1),
  }),
  counts: z.strictObject({
    selectedServices: nodeCount,
    focusServices: nodeCount,
    nonFocusServices: nodeCount,
    observedEdges: z.number().int().min(0).max(64),
    completeDependencyLists: nodeCount,
    partialDependencyLists: nodeCount,
    unavailableDependencyLists: nodeCount,
    directDependents: nodeCount,
    transitiveDependents: nodeCount,
    withoutObservedPath: nodeCount,
    cycleComponents: nodeCount,
  }),
  observedDependentSharePercent: z.number().min(0).max(100).nullable(),
});

type Service = z.infer<typeof service>;
type Findings = z.infer<typeof DependencyReachabilityFindings>;

/** Tarjan SCC traversal: at most 24 recursive frames and 64 directed edges.
 * Traversal and returned component ordering use normalized aliases only.
 */
function observedCycles(services: Service[]): string[][] {
  const byAlias = new Map(services.map(r => [r.alias, r]));
  const indexes = new Map<string, number>();
  const lowLinks = new Map<string, number>();
  const stack: string[] = [];
  const onStack = new Set<string>();
  const components: string[][] = [];
  let nextIndex = 0;
  const visit = (alias: string): void => {
    indexes.set(alias, nextIndex);
    lowLinks.set(alias, nextIndex++);
    stack.push(alias);
    onStack.add(alias);
    for (const dependency of byAlias.get(alias)!.dependsOn) {
      if (!indexes.has(dependency)) {
        visit(dependency);
        lowLinks.set(alias, Math.min(lowLinks.get(alias)!, lowLinks.get(dependency)!));
      } else if (onStack.has(dependency)) {
        lowLinks.set(alias, Math.min(lowLinks.get(alias)!, indexes.get(dependency)!));
      }
    }
    if (lowLinks.get(alias) === indexes.get(alias)) {
      const component: string[] = [];
      let member: string;
      do {
        member = stack.pop()!;
        onStack.delete(member);
        component.push(member);
      } while (member !== alias);
      component.sort(compare);
      if (component.length > 1 || byAlias.get(alias)!.dependsOn.includes(alias)) {
        components.push(component);
      }
    }
  };
  for (const r of services) if (!indexes.has(r.alias)) visit(r.alias);
  return components.sort((a, b) => compare(a[0]!, b[0]!));
}

export function assessDependencyReachability(
  raw: unknown,
  now: () => Date = () => new Date(),
): SnapshotReport<Findings> {
  const s = DependencyReachabilityInput.parse(raw);
  const services = s.services.map(r => ({ ...r, dependsOn: [...r.dependsOn].sort(compare) }))
    .sort((a, b) => compare(a.alias, b.alias));
  const focusAliases = [...s.focusAliases].sort(compare);
  const focus = new Set(focusAliases);
  const nonFocus = services.filter(r => !focus.has(r.alias));
  const reverse = new Map(services.map(r => [r.alias, [] as string[]]));
  for (const r of services) for (const dependency of r.dependsOn) {
    reverse.get(dependency)!.push(r.alias);
  }
  // An edge is dependent -> supporting dependency. Walk incoming edges from
  // the focus union; a selected node enters the queue at most once.
  const reached = new Set(focusAliases);
  const queue = [...focusAliases];
  for (let i = 0; i < queue.length; i++) {
    for (const dependent of reverse.get(queue[i]!)!) {
      if (!reached.has(dependent)) {
        reached.add(dependent);
        queue.push(dependent);
      }
    }
  }
  const directDependents = nonFocus.filter(r => r.dependsOn.some(alias => focus.has(alias)))
    .map(r => r.alias);
  const transitiveDependents = nonFocus.filter(r => reached.has(r.alias)).map(r => r.alias);
  const withoutObservedPath = nonFocus.filter(r => !reached.has(r.alias)).map(r => r.alias);
  const cycleComponents = observedCycles(services);
  const completeDependencyLists = services.filter(r => r.state === "complete").length;
  const partialDependencyLists = services.filter(r => r.state === "partial").length;
  const unavailableDependencyLists = services.filter(r => r.state === "unavailable").length;
  const completeDependencyListFraction = completeDependencyLists / services.length;
  const partial = s.selectionState === "partial" || completeDependencyLists < services.length;
  const counts = {
    selectedServices: services.length,
    focusServices: focusAliases.length,
    nonFocusServices: nonFocus.length,
    observedEdges: services.reduce((n, r) => n + r.dependsOn.length, 0),
    completeDependencyLists, partialDependencyLists, unavailableDependencyLists,
    directDependents: directDependents.length,
    transitiveDependents: transitiveDependents.length,
    withoutObservedPath: withoutObservedPath.length,
    cycleComponents: cycleComponents.length,
  };
  const findings = DependencyReachabilityFindings.parse({
    scopeAlias: s.scopeAlias,
    capturedAt: s.capturedAt,
    basis: s.basis,
    selectionState: s.selectionState,
    focusAliases, services, directDependents, transitiveDependents, withoutObservedPath,
    cycleComponents,
    coverage: { state: partial ? "partial" : "complete", completeDependencyListFraction },
    counts,
    observedDependentSharePercent: nonFocus.length > 0 && unavailableDependencyLists < services.length
      ? pct(transitiveDependents.length, nonFocus.length) : null,
  });
  if (findings.observedDependentSharePercent === null) {
    return { kind: "not_scored", reason: "insufficient_evidence", findings };
  }
  return snapshotReport({
    tool: TOOL,
    scope: { scope: s.scopeAlias, captured_at: s.capturedAt, source: "supplied selected service dependencies" },
    decision: {
      verdict: partial ? "partial_dependency_reachability" : "observed_dependency_reachability",
      headline: transitiveDependents.length + " / " + nonFocus.length
        + " selected non-focus services have an observed dependency path to a focus service.",
      score: findings.observedDependentSharePercent,
      score_semantics: "Selected non-focus services with an observed dependency path to any focus / selected non-focus services (%); descriptive reachability, not actual impact, health or independence.",
      confidence: completeDependencyListFraction,
      counts,
      rationale: [
        "Edges point from dependent to supporting dependency. Reverse reachability is a deduplicated union across foci; focus aliases are excluded from both dependent sets and the score denominator.",
        "transitiveDependents includes direct dependents and longer observed paths. Without an observed path does not establish independence or an orphan service, especially with incomplete evidence.",
        "Confidence is the complete dependency-list row fraction, not a calibrated probability. Missing selections and incomplete lists may hide paths and cycles.",
      ],
    },
    sources: [{ source: "supplied_selected_service_dependencies", status: partial ? "degraded" : "ok", records: services.length }],
    degraded: partial ? [{
      source: "supplied_selected_service_dependencies", code: "partial_data",
      reason: "Incomplete selection or at least one partial or unavailable dependency list.",
      impact: "Only supplied edges establish paths; omitted evidence can hide additional dependents and cycles.",
      confidence_penalty: 1 - completeDependencyListFraction,
    }] : [],
    affected: [],
    impact: "Descriptive observed dependency reachability only; actual operational impact, health and organizational coverage are not established.",
    skillPath: "packages/pagerduty/src/tools/tl_service_topology_snapshot/MIGRATION.md",
    rules: [
      "Use anonymous aliases for a selected graph of at most 24 services, four foci and 64 directed edges; every reference must remain inside that selection.",
      "Preserve partial, unavailable, empty, self-loop and cyclic evidence. Cycles are observed strongly connected components, not fault diagnoses.",
      "No live provider access, real service identities, credentials, remediation or execution; provenance is operator supplied.",
    ],
    findings,
  }, now);
}
