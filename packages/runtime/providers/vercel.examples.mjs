const now = 1700000000;
const teamId = "team_demo";
const project = "shop";
const base = { teamId, projectId: "prj_demo", project };
const deployment = { projectId: base.projectId, ownerId: teamId, target: "production" };
const ms = n => (now - n) * 1000;
const response = body => ({ body, headers: new Headers() });

export const examples = {
  "vercel/broken_env_recovery_check": {
    now, options: { ...base, baselineId: "dpl_first", revisedId: "dpl_second", from: now - 600, through: now,
      rules: [{ name: "API_HOST", key: "service", required: true }] },
    query: { project, baseline: "baseline", revised: "revised" },
    async mock({ path }) {
      const first = path === "/v13/deployments/dpl_first";
      return response({ ...deployment, id: first ? "dpl_first" : "dpl_second", buildingAt: ms(first ? 500 : 200),
        buildSkipped: false, build: { env: first ? ["API_HOST"] : [] } });
    },
  },
  "vercel/deployment_failure_triage": {
    now, options: { ...base, from: now - 600 }, query: { project, start: now - 600, end: now },
    async mock({ path }) {
      const attempt = { ...deployment, id: "dpl_first", createdAt: ms(510), readyState: "ERROR",
        gitSource: { type: "github", repoId: 123, sha: "a".repeat(40) } };
      if (path === "/v13/deployments/dpl_first") return response({ ...attempt, buildErrorAt: ms(501) });
      return response({ deployments: [attempt], pagination: { count: 1, next: null, prev: null } });
    },
  },
  "vercel/canary_health_snapshot": {
    now, options: { ...base, stage: "stageA", index: 0, start: now - 300, end: now - 10,
      canaryId: "dpl_second", stableId: "dpl_first", trafficComplete: true,
      canary: { requests: 200, errors: 20 }, stable: { requests: 1000, errors: 10 } },
    query: { project, stage: "stageA", minimumRequests: 100 },
    async mock({ path }) {
      if (path === "/v1/projects/prj_demo/rolling-release") return response({ rollingRelease: {
        state: "ACTIVE", startedAt: ms(400), activeStage: { index: 0 },
        canaryDeployment: { id: "dpl_second" }, currentDeployment: { id: "dpl_first" },
      } });
      return response({ runs: [{ id: "run_demo", deploymentId: "dpl_second", ownerId: teamId,
        projectId: base.projectId, status: "completed", conclusion: "succeeded" }] });
    },
  },
  "vercel/log_drain_health_check": {
    now, options: { ...base, drain: "sink", drainId: "drn_demo", from: now - 600, through: now,
      originCoverage: "complete", destinationCoverage: "complete", emissions: [{ event: "evt1", at: now - 300 }], receipts: [] },
    query: { project, drain: "sink", start: now - 600, end: now - 100, graceSeconds: 60 },
    async mock() {
      return response({ id: "drn_demo", ownerId: teamId, projectIds: [base.projectId], schemas: { log: {} },
        deliveryStats: { window: "24h", state: "failing" } });
    },
  },
  "vercel/sandbox_incident_inspector": {
    now, options: { teamId, sandbox: "box", sessionId: "sbx_demo", capturedAt: now - 10,
      commands: [{ id: "cmd_demo", command: "build", attempt: "attempt1", createdAt: now - 300, state: "running" }] },
    query: { sandbox: "box", limitSeconds: 120 },
    async mock() {
      return response({ command: { id: "cmd_demo", sessionId: "sbx_demo", startedAt: ms(220), exitCode: null } });
    },
  },
  "vercel/sso_lockout_diagnosis": {
    now, options: { teamId, team: "teamA", userId: "uid_example", user: "memberA", at: now - 300, from: now - 600,
      through: now, changesCoverage: "complete", changes: [{ id: "joined", at: now - 500, state: "confirmed" }] },
    query: { team: "teamA", user: "memberA", at: now - 300 },
    async mock() {
      return response({ events: [{ id: "evt_demo", type: "sso-login", userId: "uid_example",
        principalId: "uid_example", createdAt: ms(300) }] });
    },
  },
};
