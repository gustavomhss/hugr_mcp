// Bounded offline comparison of operator-supplied definition/service associations.
// No provider client, name matching, executable content or automation execution.
import { z } from "zod";
import {
  observationId, epochSeconds, sourceState, pct, compare, snapshotReport, type SnapshotReport,
} from "@hugr-datadog/shared/protocol/snapshot";

export const TOOL = "pd_incident_automation_definition_snapshot";
const count = z.number().int().min(0).max(24);
const serviceAliases = z.array(observationId).max(4).nullable();
const action = z.strictObject({
  alias: observationId,
  serviceAliases,
  kind: z.enum(["process_automation", "script", "unknown"]),
  runnerAssignment: z.enum(["assigned", "unassigned", "unknown"]),
  lastRunAt: epochSeconds.nullable(),
});
const workflow = z.strictObject({
  alias: observationId,
  serviceAliases,
  updatedAt: epochSeconds.nullable(),
});
const association = z.enum(["matches", "other", "unknown"]);
const recency = z.enum(["within_threshold", "older", "unknown"]);
const age = z.number().int().min(0).max(4_102_444_799).nullable();

const context = {
  scopeAlias: observationId,
  capturedAt: epochSeconds,
  basis: z.literal("supplied_explicit_service_associations"),
  incidentAlias: observationId,
  incidentServiceAlias: observationId.nullable(),
  incidentSourceState: sourceState,
  actionSourceState: sourceState,
  workflowSourceState: sourceState,
  recencyThresholdSeconds: z.number().int().min(1).max(2_678_400),
};

export const IncidentAutomationDefinitionInput = z.strictObject({
  ...context,
  actions: z.array(action).max(12),
  workflows: z.array(workflow).max(12),
}).superRefine((s, ctx) => {
  if (s.incidentSourceState === "unavailable" && s.incidentServiceAlias !== null) {
    ctx.addIssue({ code: "custom", message: "Unavailable incident context cannot carry a service association", path: ["incidentServiceAlias"] });
  }
  for (const family of ["actions", "workflows"] as const) {
    const rows = s[family];
    const state = family === "actions" ? s.actionSourceState : s.workflowSourceState;
    if (state === "unavailable" && rows.length > 0) {
      ctx.addIssue({ code: "custom", message: "Unavailable source cannot carry observations", path: [family] });
    }
    if (new Set(rows.map(r => r.alias)).size !== rows.length) {
      ctx.addIssue({ code: "custom", message: "Duplicate definition alias within source", path: [family] });
    }
    for (const [index, row] of rows.entries()) {
      if (row.serviceAliases !== null && new Set(row.serviceAliases).size !== row.serviceAliases.length) {
        ctx.addIssue({ code: "custom", message: "Duplicate service association", path: [family, index, "serviceAliases"] });
      }
      const timestamp = "lastRunAt" in row ? row.lastRunAt : row.updatedAt;
      if (timestamp !== null && timestamp > s.capturedAt) {
        ctx.addIssue({ code: "custom", message: "Recorded timestamp cannot be after the supplied capture time", path: [family, index] });
      }
    }
  }
});

type Input = z.infer<typeof IncidentAutomationDefinitionInput>;
type Association = z.infer<typeof association>;
type Recency = z.infer<typeof recency>;

function classifyAssociation(aliases: string[] | null, incidentServiceAlias: string | null): Association {
  if (aliases === null || incidentServiceAlias === null) return "unknown";
  return aliases.includes(incidentServiceAlias) ? "matches" : "other";
}

function classifyTime(timestamp: number | null, s: Input): { age: number | null; recency: Recency } {
  if (timestamp === null) return { age: null, recency: "unknown" };
  const age = s.capturedAt - timestamp;
  return { age, recency: age <= s.recencyThresholdSeconds ? "within_threshold" : "older" };
}

function derive(s: Input) {
  const actions = s.actions.map(r => {
    const time = classifyTime(r.lastRunAt, s);
    return {
      ...r,
      serviceAliases: r.serviceAliases === null ? null : [...r.serviceAliases].sort(compare),
      association: classifyAssociation(r.serviceAliases, s.incidentServiceAlias),
      lastRunAgeSeconds: time.age,
      recordedRunRecency: time.recency,
    };
  }).sort((a, b) => compare(a.alias, b.alias));
  const workflows = s.workflows.map(r => {
    const time = classifyTime(r.updatedAt, s);
    return {
      ...r,
      serviceAliases: r.serviceAliases === null ? null : [...r.serviceAliases].sort(compare),
      association: classifyAssociation(r.serviceAliases, s.incidentServiceAlias),
      updateAgeSeconds: time.age,
      definitionUpdateRecency: time.recency,
    };
  }).sort((a, b) => compare(a.alias, b.alias));
  const all = [...actions, ...workflows];
  const matchingActions = actions.filter(r => r.association === "matches");
  const comparable = all.filter(r => r.association !== "unknown").length;
  const matching = all.filter(r => r.association === "matches").length;
  const counts = {
    selectedDefinitions: all.length,
    comparableDefinitions: comparable,
    matchingDefinitions: matching,
    otherDefinitions: all.filter(r => r.association === "other").length,
    unknownAssociationDefinitions: all.length - comparable,
    matchingActions: matchingActions.length,
    matchingWorkflows: workflows.filter(r => r.association === "matches").length,
    matchingActionsRunnerAssigned: matchingActions.filter(r => r.runnerAssignment === "assigned").length,
    matchingActionsRunnerUnassigned: matchingActions.filter(r => r.runnerAssignment === "unassigned").length,
    matchingActionsRunnerUnknown: matchingActions.filter(r => r.runnerAssignment === "unknown").length,
    knownActionRunTimes: actions.filter(r => r.lastRunAt !== null).length,
    knownWorkflowUpdateTimes: workflows.filter(r => r.updatedAt !== null).length,
  };
  const partial = s.incidentSourceState !== "complete" || s.actionSourceState !== "complete"
    || s.workflowSourceState !== "complete" || s.incidentServiceAlias === null
    || comparable < all.length
    || actions.some(r => r.kind === "unknown" || r.runnerAssignment === "unknown" || r.lastRunAt === null)
    || workflows.some(r => r.updatedAt === null);
  return {
    ...s, actions, workflows, counts,
    coverage: {
      state: partial ? "partial" as const : "complete" as const,
      comparableDefinitionFraction: all.length > 0 ? comparable / all.length : null,
    },
    matchedDefinitionSharePercent: comparable > 0 ? pct(matching, comparable) : null,
  };
}

export const IncidentAutomationDefinitionFindings = z.strictObject({
  ...context,
  actions: z.array(action.extend({ association, lastRunAgeSeconds: age, recordedRunRecency: recency })).max(12),
  workflows: z.array(workflow.extend({ association, updateAgeSeconds: age, definitionUpdateRecency: recency })).max(12),
  counts: z.strictObject({
    selectedDefinitions: count, comparableDefinitions: count, matchingDefinitions: count,
    otherDefinitions: count, unknownAssociationDefinitions: count,
    matchingActions: count, matchingWorkflows: count,
    matchingActionsRunnerAssigned: count, matchingActionsRunnerUnassigned: count,
    matchingActionsRunnerUnknown: count, knownActionRunTimes: count, knownWorkflowUpdateTimes: count,
  }),
  coverage: z.strictObject({
    state: z.enum(["complete", "partial"]),
    comparableDefinitionFraction: z.number().min(0).max(1).nullable(),
  }),
  matchedDefinitionSharePercent: z.number().min(0).max(100).nullable(),
}).superRefine((f, ctx) => {
  const { counts: _counts, coverage: _coverage, matchedDefinitionSharePercent: _percent, actions, workflows, ...base } = f;
  const input = IncidentAutomationDefinitionInput.safeParse({
    ...base,
    actions: actions.map(({ association: _association, lastRunAgeSeconds: _age, recordedRunRecency: _recency, ...row }) => row),
    workflows: workflows.map(({ association: _association, updateAgeSeconds: _age, definitionUpdateRecency: _recency, ...row }) => row),
  });
  if (!input.success) {
    ctx.addIssue({ code: "custom", message: "Findings contain inconsistent source observations" });
    return;
  }
  const expected = derive(input.data);
  for (const key of ["actions", "workflows", "counts", "coverage", "matchedDefinitionSharePercent"] as const) {
    if (JSON.stringify(f[key]) !== JSON.stringify(expected[key])) {
      ctx.addIssue({ code: "custom", message: "Derived findings do not match retained observations", path: [key] });
    }
  }
});

type Findings = z.infer<typeof IncidentAutomationDefinitionFindings>;

export function assessIncidentAutomationDefinition(
  raw: unknown, now: () => Date = () => new Date(),
): SnapshotReport<Findings> {
  const s = IncidentAutomationDefinitionInput.parse(raw);
  const findings = IncidentAutomationDefinitionFindings.parse(derive(s));
  if (findings.matchedDefinitionSharePercent === null) {
    return { kind: "not_scored", reason: "insufficient_evidence", findings };
  }
  const coverage = findings.coverage.comparableDefinitionFraction!;
  const partial = findings.coverage.state === "partial";
  return snapshotReport({
    tool: TOOL,
    scope: { scope: s.scopeAlias, captured_at: s.capturedAt, source: "supplied anonymous incident and explicit automation definition associations" },
    decision: {
      verdict: partial ? "partial_automation_definition_association" : "observed_automation_definition_association",
      headline: findings.counts.matchingDefinitions + " / " + findings.counts.comparableDefinitions + " comparable supplied definitions explicitly match the supplied incident service.",
      score: findings.matchedDefinitionSharePercent,
      score_semantics: "Matching supplied definitions / supplied definitions with comparable known service associations (%). Descriptive selection membership, not readiness, execution success, incident coverage or risk.",
      confidence: coverage,
      counts: findings.counts,
      rationale: [
        "Associations are operator-supplied normalized aliases, not discovered or independently verified. Unknown mappings are excluded from the denominator; explicit empty mappings are comparable nonmatches.",
        "Runner assignment is retained independently of action kind. It proves no runner availability, permissions, prerequisites or action applicability; a script with no runner is not declared unusable.",
        "A last-run timestamp proves no execution outcome or association with this incident. Workflow update timestamps describe definitions only. Confidence is comparable / selected definitions, not a calibrated probability.",
      ],
    },
    sources: [
      { source: "supplied_incident_context", status: s.incidentSourceState === "complete" && s.incidentServiceAlias !== null ? "ok" : "degraded", records: s.incidentSourceState === "unavailable" ? 0 : 1 },
      { source: "supplied_action_definitions", status: s.actionSourceState === "complete" ? "ok" : "degraded", records: s.actions.length },
      { source: "supplied_workflow_definitions", status: s.workflowSourceState === "complete" ? "ok" : "degraded", records: s.workflows.length },
    ],
    degraded: partial ? [{
      source: "supplied_automation_definition_observations", code: "partial_data",
      reason: "Incomplete source selection, unresolved association or unknown definition metadata is retained.",
      impact: "Only supplied comparable associations determine the share; unobserved definitions or metadata may change interpretation. No readiness or execution result is established.",
      confidence_penalty: 1 - coverage,
    }] : [],
    affected: [],
    impact: "Offline definition/service comparison only. No live discovery, runbook invocation, workflow execution status, affected resources, operational readiness or approval is established.",
    skillPath: "packages/pagerduty/src/tools/tl_incident_automation_triage/MIGRATION.md",
    rules: [
      "Supply at most 12 action definitions and 12 workflow definitions, with at most four explicit service aliases each. Each source selection is caller-declared; complete does not establish full account coverage.",
      "Null service mappings, timestamps and incident service mean unknown. Empty service mappings explicitly mean no listed associations. Unavailable sources must carry no rows.",
      "Use capture-relative integer seconds for timestamp ages; the recency threshold is inclusive. A future timestamp is rejected, and null lastRunAt is not interpreted as never executed.",
      "No real identities, raw names/descriptions, scripts, commands, credentials, provider lookup or changes. Alias syntax alone does not prove anonymization; the caller must normalize safely.",
    ],
    findings,
  }, now);
}
