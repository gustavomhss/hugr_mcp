const now = 1700000000;
const start = now - 3600;
const base = { now, query: {} };
const reply = (body) => ({ body, headers: new Headers() });
const ref = (id) => ({ id, type: "technical_service_reference" });
const graph = { A: ["C", "B"], B: ["A", "D", "X"], C: ["D"], D: [] };

async function mock({ path, query }) {
  if (path === "/incidents/I1")
    return reply({ incident: { id: "I1", service: { id: "A" }, created_at: new Date(start * 1000).toISOString() } });
  for (const service of Object.keys(graph)) {
    if (path === "/service_dependencies/technical_services/" + service) {
      return reply({
        relationships: Object.entries(graph).flatMap(([source, targets]) =>
          targets.filter(target => source === service || target === service).map(target => ({
            id: "D" + source + target, type: "service_dependency",
            dependent_service: ref(source), supporting_service: ref(target),
          }))),
      });
    }
    if (path === "/services/" + service) return reply({ service: { id: service, teams: [{ id: "OPS" }] } });
    if (path === "/services/" + service + "/custom_fields/values") {
      return reply({ custom_fields: service === "C" ? [] : [{ id: "ONCALL", type: "field_value", value: null }] });
    }
  }
  if (path === "/automation_actions/invocations" && query.incident_id === "I1") {
    return reply({
      invocations: [
        {
          id: "RUN1",
          type: "invocation",
          action_id: "B",
          action_snapshot: { name: "Synthetic check", action_type: "process_automation" },
          runner_id: "RUNNER1",
          state: "completed",
          timing: [
            { state: "created", timestamp: new Date((start + 100) * 1000).toISOString() },
            { state: "completed", timestamp: new Date((start + 105) * 1000).toISOString() },
          ],
          metadata: { incident: { id: "I1", type: "incident_reference" }, agent: { id: "PUSER1", type: "user_reference" } },
        },
      ],
    });
  }
  throw Error("unexpected PagerDuty request");
}
const step = (step, result, limit) => ({
  step,
  result,
  criterion: "elapsed",
  version: "v1",
  parameters: [{ key: "seconds", value: limit }],
});

export const tasks = {
  "pagerduty/deployment_rca": {
    ...base,
    mock,
    question: "Which production deployment belongs in the incident review?",
    requires:
      "Provide environment-tagged deployment records. Current direct dependencies may differ from the graph at opening.",
    options: {
      incident: "I1",
      environment: "production",
      lookbackMinutes: 30,
      deployments: {
        coverage: "complete",
        records: [
          { change: "deploy1", service: "A", environment: "test", at: start - 60 },
          { change: "deploy2", service: "B", environment: "production", at: start - 600 },
        ],
      },
    },
    expected: {
      "candidates.0.change": "deploy2",
      "candidates.0.link": "direct_dependency",
      "candidates.0.beforeSeconds": 600,
      "excluded.0.reason": "environment",
    },
  },
  "pagerduty/escalation_resolver": {
    ...base,
    question: "Which shift handoff still lacks acknowledgment after fifteen minutes?",
    requires:
      "Supply the shift interval, agreed deadline and acknowledgment log through cutoff. This only measures documentation.",
    options: {
      shift: "morning",
      start,
      end: now,
      deadlineMinutes: 15,
      log: {
        shift: "morning",
        cutoff: now,
        coverage: "complete",
        events: [
          { transfer: "handoff1", type: "request", at: now - 1200 },
          { transfer: "handoff2", type: "request", at: now - 300 },
        ],
      },
    },
    expected: { "overdueWindows.confirmed.seconds": 300, "transfers.0.transfer": "handoff1", "transfers.0.state": "overdue", "transfers.1.state": "pending" },
  },
  "pagerduty/incident_automation_triage": {
    ...base,
    mock,
    question: "Which versioned service action has a recorded invocation on I1?",
    requires:
      "Supply service action versions and known invocation IDs. A recorded invocation state alone cannot establish an effect.",
    options: {
      incident: "I1",
      catalog: {
        service: "A",
        coverage: "complete",
        definitions: [
          { action: "A", version: "v1", invocationIds: ["RUN2"] },
          { action: "B", version: "v3", invocationIds: ["RUN1"] },
        ],
      },
    },
    expected: {
      followUp: [],
      "actions.0.evidence": "association_only",
      "actions.1.version": "v3",
      "actions.1.records.0.state": "completed",
      "actions.1.records.0.createdAt": 1699996500,
    },
  },
  "pagerduty/related_incident_audit": {
    ...base,
    question: "Which incident pairs still need review after reconciling duplicate nominations?",
    requires: "Supply a review queue, its coverage and dated decisions. No incident similarity is inferred.",
    options: {
      queue: {
        cutoff: now,
        coverage: "complete",
        nominations: [
          { a: "A", b: "B", group: "g1", at: start },
          { a: "B", b: "A", group: "g2", at: start + 100 },
          { a: "C", b: "D", group: "g1", at: now - 300 },
        ],
        decisions: [
          { a: "A", b: "B", decision: "confirmed", at: now - 100 },
          { a: "B", b: "A", decision: "dismissed", at: now - 90 },
        ],
      },
    },
    expected: {
      "conflictReview.0.anonymous": 2,
      "pending.0.groups": ["g1", "g2"],
      "pending.0.ageSeconds": 3600,
      "pending.0.reason": "conflict",
      "pending.1.reason": "awaiting_review",
      reviewed: [],
    },
  },
  "pagerduty/required_field_audit": {
    ...base,
    mock,
    question: "Which critical service needs its on-call custom field populated, and which needs verification?",
    requires:
      "Select services and classes and provide the policy version with custom field IDs. Completeness of field values is outside scope.",
    options: {
      services: [
        { service: "A", class: "critical" },
        { service: "B", class: "experimental" },
        { service: "C", class: "critical" },
      ],
      policy: { version: "v2", rules: [{ rule: "r1", class: "critical", field: "ONCALL" }] },
    },
    expected: {
      "reviewCover.includingUnknown.teamIndexes": [0],
      "backlog.0.service": "A",
      "backlog.0.state": "missing",
      "backlog.1.state": "unknown",
      "byTeam.0.team": "OPS",
      notApplicable: ["B"],
    },
  },
  "pagerduty/service_topology_snapshot": {
    ...base,
    mock,
    question: "Through which selected service does A depend on D?",
    requires: "Authorize selected technical service IDs and focus IDs. Paths outside the selection are not searched.",
    options: { services: ["A", "B", "C", "D"], focus: ["D"] },
    expected: { "paths.0.path": ["A", "B", "D"], "paths.0.partialLists": ["B"], "graph.1.dependsOn": ["A", "D"] },
  },
  "pagerduty/status_post_ready": {
    ...base,
    mock,
    question: "Which channels have overdue incident updates, and when is the next deadline?",
    requires:
      "Provide the incident schedule, coverage by channel and publication receipts. A publication cannot establish delivery.",
    options: {
      incident: "I1",
      schedule: {
        incident: "I1",
        commitments: [
          { commitment: "first", channel: "A", due: now - 60 },
          { commitment: "first", channel: "B", due: now - 60 },
          { commitment: "first", channel: "C", due: now - 60 },
          { commitment: "second", channel: "A", due: now + 840 },
        ],
      },
      publications: {
        incident: "I1",
        cutoff: now,
        channels: [
          { channel: "A", coverage: "complete" },
          { channel: "B", coverage: "partial" },
          { channel: "C", coverage: "complete" },
        ],
        records: [{ incident: "I1", commitment: "first", channel: "A", at: now - 60 }],
      },
    },
    expected: {
      "updates.0.state": "on_time",
      "updates.1.state": "unknown",
      "updates.2.state": "overdue",
      uncovered: ["B"],
      nextDue: 1700000840,
    },
  },
  "pagerduty/workflow_finder": {
    ...base,
    question: "Which rehearsal step newly failed with the same criterion and parameters?",
    requires: "Supply two time-ordered rehearsal reports with stable step identities and complete parameter sets.",
    options: {
      before: { workflow: "failover", at: start, steps: [step("A", "pass", 60), step("B", "pass", 60)] },
      after: { workflow: "failover", at: now, steps: [step("B", "fail", 30), step("A", "fail", 60)] },
    },
    expected: {
      regressions: ["A"],
      "comparison.1.state": "criterion_changed",
      "comparison.1.changedParameters": ["seconds"],
    },
  },
};
