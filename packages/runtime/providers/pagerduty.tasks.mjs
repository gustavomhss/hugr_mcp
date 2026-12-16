import { examples } from "./pagerduty.examples.mjs";

const health = "pagerduty/incident_health_snapshot";
const context = "pagerduty/incident_context";
const grouping = "pagerduty/alert_grouping_diagnosis";
const oncall = "pagerduty/oncall_program_health_audit";
const incident = { incident: "PINC1", incidentId: "case1", serviceId: { fromIncident: true } };

export const tasks = {
  [health]: {
    ...examples[health],
    excluded: { minimumStableMinutes: 30 },
    query: { incidentId: "case1" },
    options: { ...incident, mode: "current_impacts" },
    question: "How many business services are reported impacted now, and can we establish sustained recovery?",
    requires: "No ledger for current impacts. Recovery needs independent status intervals.",
    expected: {
      coverage: "partial", "currentImpacts.count": 1, "currentImpacts.serviceIds": ["business1"],
      "currentImpacts.recovery": "unknown", "currentImpacts.openedAt": 1699996400,
    },
  },
  [context]: {
    ...examples[context],
    options: { ...incident, mode: "current_context" },
    async mock(request) {
      const { body, headers } = await examples[context].mock(request);
      if (!body.incident) return { body, headers };
      return { body: { incident: { ...body.incident, escalation_policy: { id: "PPOL1" }, teams: [{ id: "PTEAM" }] } }, headers };
    },
    question: "Do the current incident and service show the same escalation policy and teams?",
    requires: "No history for current alignment. Opening alignment needs independently dated records.",
    expected: {
      coverage: "partial", opening: null, subsequent: [],
      "current.policyVsIncident": "different", "current.teamsVsIncident": "match",
    },
  },
  [grouping]: {
    ...examples[grouping],
    options: { mode: "observed_groups", serviceId: "PSERVICE", ...examples[grouping].query },
    question: "Which observed incident group has the most alerts in this hour?",
    requires: "No reviews for group sizes. Mixing needs independent reviews and grouping revisions.",
    expected: {
      status: "partial", "observed.alertCount": 3, "observed.groupCount": 2, "observed.mixing": "unknown",
      "observed.groups.0.group": "group1", "observed.groups.0.alertCount": 2, "observed.groups.0.lastAt": 1699996405,
    },
  },
  [oncall]: {
    ...examples[oncall],
    options: { team: "ops", teamId: "PTEAM", scheduleIds: "for_team", trailingMinutes: 240 },
    async mock(request) {
      if (request.path !== "/schedules") return examples[oncall].mock(request);
      return { body: { schedules: [{ id: "PSCHED" }], limit: 25, offset: 0, more: false }, headers: new Headers() };
    },
    question: "Who exceeded twice the median scheduled time over the last 240 complete minutes?",
    requires: "Authorize all visible team schedules. No roster or shift export is needed.",
    expected: {
      status: "compared", medianMinutes: 30, "members.4.member": "member5",
      "members.4.uniqueMinutes": 120, "members.4.above": true,
      "staffing.soloMinutes": 240, "staffing.uncoveredMinutes": 0,
      "staffing.soleAssignees.0": { member: "member5", minutes: 120 },
    },
  },
};
