const now = 1700000000;
const opened = now - 3600;
const date = s => new Date(1000 * s).toISOString();
const service = { id: "PSERVICE" };
const incident = { id: "PINC1", created_at: date(opened), service };
const common = { incidentId: "case1", incident: incident.id, serviceId: service.id };
const response = body => ({ body, headers: new Headers() });
const page = { more: false, offset: 0, limit: 25 };
const team = { id: "PTEAM" };
const users = [1, 2, 3, 4, 5].map(n => ({ user: { id: "PUSER" + n } }));
const start = Math.floor(now / 60) - 240;
const end = start + 240;

export const examples = {
  "pagerduty/incident_health_snapshot": {
    now, options: { ...common, cutoff: now, servicesComplete: true, historyComplete: true,
      historicalServiceIds: ["PBIZ1"],
      intervals: [
        { serviceId: "PBIZ1", start: opened, end: opened + 600, state: "impacted" },
        { serviceId: "PBIZ1", start: opened + 600, end: now, state: "operational" },
        { serviceId: "PBIZ2", start: opened, end: now, state: "impacted" },
      ] },
    query: { incidentId: "case1", minimumStableMinutes: 30 },
    async mock({ path }) {
      if (path === "/incidents/PINC1") return response({ incident });
      if (path === "/incidents/PINC1/business_services/impacts") return response({
        next_cursor: null, limit: 100, services: [{ id: "PBIZ2", type: "business_service", status: "impacted" }],
      });
      throw Error("unexpected_path");
    },
  },
  "pagerduty/incident_context": {
    now, options: { ...common, account: "demo", opening: { policy: "PPOL1", teams: [team.id] },
      current: { start: opened + 600, policy: "PPOL2", teams: [team.id] }, historyComplete: true,
      previous: [{ start: opened - 600, end: opened + 600, policy: "PPOL1", teams: [team.id] }] },
    query: { incidentId: "case1" },
    async mock({ path }) {
      if (path === "/incidents/PINC1") return response({ incident });
      if (path === "/services/PSERVICE") return response({
        service: { ...service, escalation_policy: { id: "PPOL2" }, teams: [team] },
      });
      throw Error("unexpected_path");
    },
  },
  "pagerduty/alert_grouping_diagnosis": {
    now, options: { account: "demo", service: "api", serviceId: service.id, since: opened - 60, start: opened, end: now,
      versionsComplete: true, reviewsComplete: true, cohortComplete: false,
      versions: [{ version: "a", start: opened, end: opened + 600 }, { version: "b", start: opened + 600, end: now }],
      reviews: [{ alertId: "PA1", problem: "db" }, { alertId: "PA2", problem: "api" }, { alertId: "PA3", problem: "db" }] },
    query: { service: "api", start: opened, end: now },
    async mock({ path }) {
      if (path === "/incidents") return response({ ...page, incidents: [incident, { ...incident, id: "PINC2", created_at: date(opened + 600) }] });
      if (path === "/incidents/PINC1/alerts") return response({ ...page, alerts: [
        { id: "PA1", service, incident: { id: "PINC1" }, created_at: date(opened) },
        { id: "PA2", service, incident: { id: "PINC1" }, created_at: date(opened + 5) },
      ] });
      if (path === "/incidents/PINC2/alerts") return response({ ...page, alerts: [
        { id: "PA3", service, incident: { id: "PINC2" }, created_at: date(opened + 600) },
      ] });
      throw Error("unexpected_path");
    },
  },
  "pagerduty/oncall_program_health_audit": {
    now, options: { team: "ops", teamId: team.id, scheduleIds: ["PSCHED"], start, end },
    query: { team: "ops", start, end, multiplier: 2 },
    async mock({ path }) {
      if (path === "/teams/PTEAM/members") return response({ ...page, members: users });
      if (path === "/schedules/PSCHED") return response({ schedule: {
        id: "PSCHED", teams: [team], final_schedule: {
          rendered_schedule_entries: users.map(({ user }, i) => ({
            user, start: date((start + i * 30) * 60), end: date((i === 4 ? end : start + (i + 1) * 30) * 60),
          })),
        },
      } });
      throw Error("unexpected_path");
    },
  },
};
