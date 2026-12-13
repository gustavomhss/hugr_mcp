const now = 1700000000;
const teamId = "team_demo";
const project = "shop";
const base = { teamId, projectId: "prj_demo", project };
const deployment = { projectId: base.projectId, ownerId: teamId, target: "production" };
const ms = n => (now - n) * 1000;
const response = body => ({ body, headers: new Headers() });

// Vercel returns different deployment shapes in the list, owner detail and rolling release.
export function ownerDeployment(id, buildingAt, readyState = "READY") {
  return { ...deployment, id, name: project, url: id.slice(4) + ".example.com", createdAt: buildingAt - 1000,
    aliasAssigned: readyState === "READY", bootedAt: buildingAt, buildingAt, build: { env: [] }, buildSkipped: false,
    createdIn: "iad1", creator: { uid: "uid_example" }, duration: {}, env: [], inspectorUrl: null,
    isInConcurrentBuildsQueue: false, isInSystemBuildsQueue: false, meta: {}, plan: "pro", projectSettings: {},
    public: false, readyState, regions: ["iad1"], routes: [], status: readyState, type: "LAMBDAS", version: 2 };
}
export function rollingRelease(canary, stable, targetPercentage) {
  const activeStage = { index: 0, duration: null, isFinalStage: false, requireApproval: true, targetPercentage };
  const nextStage = { index: 1, duration: null, isFinalStage: true, requireApproval: false, targetPercentage: 100 };
  const release = (id, createdAt) => ({ id, name: project, readyState: "READY", createdAt, url: id.slice(4) + ".example.com" });
  return { state: "ACTIVE", substate: null, advancementType: "manual-approval", startedAt: ms(400), updatedAt: ms(400),
    activeStage, nextStage, stages: [activeStage, nextStage], queuedDeploymentId: null,
    canaryDeployment: release(canary, ms(500)), currentDeployment: release(stable, ms(900)) };
}
export function checkRun(deploymentId, checkId, id, conclusion, elapsed) {
  const start = ms(120), end = start + elapsed;
  return { ownerId: teamId, projectId: base.projectId, deploymentId, id, checkId, name: checkId,
    source: { origin: "api", subKind: "vercel-native-check" }, timeout: 300, createdAt: start, updatedAt: end,
    ...(conclusion ? { startedAt: start, completedAt: end, status: "completed", conclusion } : { status: "queued" }) };
}

export const examples = {
  "vercel/broken_env_recovery_check": {
    now, options: { ...base, baselineId: "dpl_first", revisedId: "dpl_second", from: now - 600, through: now,
      rules: [{ name: "API_HOST", key: "service", required: true }] },
    query: { project, baseline: "baseline", revised: "revised" },
    async mock({ path }) {
      const first = path === "/v13/deployments/dpl_first";
      return response({ ...ownerDeployment(first ? "dpl_first" : "dpl_second", ms(first ? 500 : 200)),
        build: { env: first ? ["API_HOST"] : [] } });
    },
  },
  "vercel/deployment_failure_triage": {
    now, options: { ...base, from: now - 600 }, query: { project, start: now - 600, end: now },
    async mock({ path }) {
      const gitSource = { type: "github", repoId: 123, sha: "a".repeat(40) };
      const attempt = { ...deployment, id: "dpl_first", uid: "dpl_first", created: ms(510), createdAt: ms(510),
        creator: { uid: "uid_example" }, name: project, team: { id: teamId, name: "Example", slug: "example" },
        url: "first.example.com", inspectorUrl: null, type: "LAMBDAS", readyState: "ERROR", gitSource };
      if (path === "/v13/deployments/dpl_first")
        return response({ ...ownerDeployment("dpl_first", ms(509), "ERROR"), gitSource, buildErrorAt: ms(501) });
      return response({ deployments: [attempt], pagination: { count: 1, next: null, prev: null } });
    },
  },
  "vercel/canary_health_snapshot": {
    now, options: { ...base, stage: "stageA", index: 0, start: now - 300, end: now - 10,
      canaryId: "dpl_second", stableId: "dpl_first", trafficComplete: true,
      canary: { requests: 200, errors: 20 }, stable: { requests: 1000, errors: 10 } },
    query: { project, stage: "stageA", minimumRequests: 100 },
    async mock({ path }) {
      if (path === "/v1/projects/prj_demo/rolling-release")
        return response({ rollingRelease: rollingRelease("dpl_second", "dpl_first", 15) });
      return response({ runs: [checkRun("dpl_second", "check_demo", "run_demo", "succeeded", 5000)] });
    },
  },
  "vercel/log_drain_health_check": {
    now, options: { ...base, drain: "sink", drainId: "drn_demo", from: now - 600, through: now,
      originCoverage: "complete", destinationCoverage: "complete", emissions: [{ event: "evt1", at: now - 300 }], receipts: [] },
    query: { project, drain: "sink", start: now - 600, end: now - 100, graceSeconds: 60 },
    async mock() {
      return response({ id: "drn_demo", ownerId: teamId, projectIds: [base.projectId], schemas: { log: {} },
        name: "Log destination", createdAt: ms(90000), updatedAt: ms(300), source: { kind: "self-served" },
        delivery: { type: "http", endpoint: "https://logs.invalid", encoding: "json", headers: {} },
        deliveryStats: { window: "24h", state: "failing", attempts: 20, failures: 20,
          totalFailedDeliveries: 20, totalRetriedDeliveries: 0, totalSuccessfulDeliveries: 0 } });
    },
  },
  "vercel/sandbox_incident_inspector": {
    now, options: { teamId, sandbox: "box", sessionId: "sbx_demo", capturedAt: now - 10,
      commands: [{ id: "cmd_demo", command: "build", attempt: "attempt1", createdAt: now - 300, state: "running" }] },
    query: { sandbox: "box", limitSeconds: 120 },
    async mock() {
      return response({ command: { id: "cmd_demo", sessionId: "sbx_demo", name: "build", args: [], cwd: "/app", startedAt: ms(220), exitCode: null } });
    },
  },
  "vercel/sso_lockout_diagnosis": {
    now, options: { teamId, team: "teamA", userId: "uid_example", user: "memberA", at: now - 300, from: now - 600,
      through: now, changesCoverage: "complete", changes: [{ id: "joined", at: now - 500, state: "confirmed" }] },
    query: { team: "teamA", user: "memberA", at: now - 300 },
    async mock() {
      return response({ events: [{ id: "evt_demo", type: "sso-login", userId: "uid_example",
        principalId: "uid_example", createdAt: ms(300), text: "SSO login", entities: [] }] });
    },
  },
};
