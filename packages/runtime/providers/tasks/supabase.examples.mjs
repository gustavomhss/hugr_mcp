import { edgeFunction, poolerConfig } from "../supabase.examples.mjs";

const ref = "abcdefghijklmnopqrst", now = 1700000000, at = now - 60;
const read = (suffix, body) => async ({ path, query = {} }) => {
  if (path !== "/v1/projects/" + ref + suffix || Object.keys(query).length) throw Error("Unexpected request");
  return { body, headers: new Headers() };
};
const fn = "worker", coverage = "complete";
const build = { ref, fn, coverage, revision: "a".repeat(40), bytes: 1000,
  dependenciesSha256: "b".repeat(64), parametersSha256: "c".repeat(64) };
const files = hash => [{ file: "A", sha256: hash.repeat(64) }, { file: "B", sha256: "f".repeat(64) }];
const pool = { identifier: ref, mode: "transaction", side: "client" };
const owner = "o1", bucket = "app";
const storage = { ref, bucket, coverage, at, unit: "bytes", ordering: "index_v2" };
const parts = (a, b) => [{ start: 0, end: 50, bytes: a }, { start: 50, end: 100, bytes: b }];

export const tasks = {
  "supabase/edge_deploy_readiness": {
    now, query: {}, question: "Did equal-sized builds of worker produce identical bytes? Which component changed?",
    requires: "Two independent CI manifests with common file aliases, source revision, dependency, parameter and output hashes.",
    options: { ref, fn, first: { ...build, run: "one", artifactSha256: "1".repeat(64), files: files("a") },
      second: { ...build, run: "two", artifactSha256: "2".repeat(64), files: files("b") } },
    expected: { repeatability: "different", "files.0.file": "A", "files.0.result": "changed", "files.1.result": "same" },
  },
  "supabase/jwt_rotation_scope": {
    now, query: {}, question: "Which function settings differ from policy r7 after applying current exceptions?",
    requires: "A versioned policy keyed by function IDs, including approved expiry times. This only compares configuration.",
    options: { ref, policy: { ref, revision: "r7", rules: [
      { id: "a1", fn: "A", verify: true }, { id: "b1", fn: "B", verify: true },
      { id: "c1", fn: "C", verify: true, exceptionUntil: now + 100 },
    ] } },
    mock: read("/functions", [{ ...edgeFunction("c1", "worker-c"), verify_jwt: false },
      { ...edgeFunction("a1", "worker-a"), verify_jwt: false }, edgeFunction("b1", "worker-b")]),
    expected: { deviations: 1, unknown: 1, exceptions: 1, "functions.0.result": "deviation",
      "functions.1.result": "missing_flag", "functions.2.result": "exception" },
  },
  "supabase/network_threat_view": {
    now, query: {}, question: "Does the reviewed office address leave the proposed IPv4 set?",
    requires: "Authorized address aliases and a proposal or pending provider list. Membership alone cannot determine reachability.",
    options: { ref, inventory: { ref, addresses: [{ label: "office", ip: "192.0.2.130" }] },
      proposal: { ref, revision: "v2", coverage, cidrs: ["192.0.2.0/25"] } },
    mock: read("/network-restrictions", { entitlement: "allowed", status: "applied",
      config: { dbAllowedCidrs: ["192.0.2.0/24"] } }),
    expected: { "changes.0.result": "leaves", "changes.0.before": true, "changes.0.after": false },
  },
  "supabase/replica_scale_readiness": {
    now, query: {}, question: "How many more workers fit, and how many connections would three extra workers exceed the budget by?",
    requires: "One recent usage reading per selected pool and side, explicit reserves and maximum additional demand per worker.",
    options: { ref, requested: 3, maxAgeSeconds: 120,
      pools: [{ ...pool, pool: "app", reserve: 10, perReplica: 15 }],
      readings: { ref, at, rows: [{ ...pool, used: 60 }] } },
    mock: read("/config/database/pooler", [poolerConfig()]),
    expected: { additional: 2, limiting: ["app"], plan: "exceeds", "pools.0.overBy": 15,
      "demandLimits.pools.0.maxPerReplica": 10, "demandLimits.pools.0.reductionPerReplica": 5 },
  },
  "supabase/session_compromise_assessment": {
    now, query: {}, question: "Which identity login has an explicit event reference despite equal identity timestamps?",
    requires: "An authorized profile and login export with consistent opaque owner and identity aliases. No session or credential fields.",
    options: { ref, owner, start: at - 120, end: now,
      profile: { ref, owner, coverage, lastLogin: at + 5,
        identities: ["A", "B"].map(id => ({ id, owner, provider: "same", lastLogin: at })) },
      logins: { ref, coverage, events: [{ owner, identity: "A", at }] } },
    expected: { "identities.0.deltaSeconds": -5, "identities.0.identityEvents": [0], "identities.1.identityEvents": [] },
  },
  "supabase/storage_compliance_snapshot": {
    now, query: {}, question: "Which disjoint storage partitions differ even though total volume matches?",
    requires: "Two same-instant bucket manifests using identical half-open key intervals and byte units.",
    options: { ref, bucket, expected: { ...storage, parts: parts(100, 100) }, observed: { ...storage, parts: parts(90, 110) } },
    expected: { "totals.shortageBytes": 10, "totals.excessBytes": 10, "pairs.0.result": "shortage", "pairs.1.result": "excess" },
  },
};
