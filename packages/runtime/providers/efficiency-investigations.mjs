// Explicit checkout-only EFF candidate. The six stable investigations stay unchanged.
import { createHash } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import { z } from "zod";
import { defineObservationTool } from "../src/observation-tool.ts";
import { errorResult } from "../src/registry.ts";
import { collectBatch } from "./session.mjs";
import { CollectionFailure, connectionSchema } from "./transport.mjs";
import { collectors as awsMetrics } from "./aws-metrics.mjs";
import { collectors as awsRecords } from "./aws-records.mjs";
import { tasks } from "./tasks/index.mjs";
import { capacity, rds } from "./efficiency-decisions.mjs";

const names = {
  capacity: "investigate_joint_capacity_plan",
  rds: "investigate_rds_economic_review_priority",
};
const ids = {
  lambda: "aws-lambda/concurrency_capacity_planner",
  pool: "supabase/replica_scale_readiness",
  cpu: "aws-rds/db_cost_optimizer",
  storage: "aws-rds/db_instance_health",
};
const obj = z.strictObject;
const alias = z.string().regex(/^[A-Za-z0-9_.-]{1,64}$/);
const time = z.int().min(0).max(4102444799);
const units = z.int().min(0).max(1e9);
const money = z.int().min(0).max(64_000_000_000_000);
const signed = z.int().min(-10_000_000_000_000).max(10_000_000_000_000);
const hash = value => createHash("sha256").update(JSON.stringify(value)).digest("hex");
const sha = z.string().regex(/^[a-f0-9]{64}$/);
const scope = obj({ service: alias, environment: alias, caseId: alias, start: time, end: time })
  .refine(s => s.start < s.end);
const capacityPlan = obj({
  planRevision: alias, nRequested: z.int().min(1).max(10000), slotsPerWorker: units.min(1),
  regionalFloor: units, baseReservation: units, validUntil: time, effectiveFrom: time,
  bindingAttested: z.literal(true), limitsStableSince: time, simultaneousAdditiveDemand: z.literal(true),
  maxAgeSeconds: z.int().min(1).max(300), maxCollectionSkewSeconds: z.int().min(0).max(120),
}).refine(p => p.baseReservation + p.nRequested * p.slotsPerWorker <= 1e9);
const rdsPolicy = obj({
  revision: alias, lowCpuBps: z.int().min(0).max(10000), thresholdPercent: z.int().min(1).max(99),
  horizonSeconds: z.int().min(1).max(300), responseLeadSeconds: z.int().min(0).max(300),
  maxStorageAgeSeconds: z.int().min(1).max(300), maxCpuAgeSeconds: z.int().min(1).max(172800),
}).refine(p => p.responseLeadSeconds <= p.horizonSeconds);
const aws = connectionSchema("aws");
const db = obj({
  id: z.string().regex(/^[A-Za-z][A-Za-z0-9_-]{0,23}$/),
  name: z.string().regex(/^[a-z][a-z0-9-]{0,62}$/),
  resourceId: z.string().regex(/^db-[A-Z0-9]{1,60}$/),
  stableSince: time, tagValue: alias.optional(),
});
const poolOptions = tasks.get(ids.pool).config;
const caseSchema = z.union([
  obj({
    version: z.literal(1), question: z.literal(names.capacity), scope, plan: capacityPlan,
    aws: obj({ connection: aws, scopeAlias: alias, targetName: z.string().min(1).max(64) }),
    supabase: poolOptions, peakBasis: z.enum(["instantaneous", "complete_buckets"]),
  }),
  obj({
    version: z.literal(1), question: z.literal(names.rds), scope, policy: rdsPolicy,
    bindingAttested: z.literal(true),
    aws: obj({ connection: aws, accountAlias: alias, databases: z.array(db).min(1).max(8) }),
    cpuDayStart: time, storageAsOf: time,
    cost: obj({ exclusiveAllocationTag: z.string().min(1).max(64),
      acceptCostExplorerCharges: z.literal(true), tagValueExclusivityAttested: z.literal(true) }).optional(),
  }),
]);
const unique = a => new Set(a).size === a.length;
const check = valid => { if (!valid) throw new CollectionFailure("invalid_config"); };
function source(id, options, connection) {
  return { id, options, ...(connection && { connection }) };
}

function prepare(raw) {
  const parsed = caseSchema.safeParse(raw);
  check(parsed.success);
  const c = parsed.data;
  let selection, queries, plan, policy;
  if (c.question === names.capacity) {
    const p = c.plan, s = c.supabase, w = s.peakWindow;
    check(p.effectiveFrom <= c.scope.start && p.validUntil > c.scope.end &&
      p.limitsStableSince <= c.scope.start);
    check(s.requested === p.nRequested && s.maxAgeSeconds === p.maxAgeSeconds &&
      s.pools.length <= 8 && s.pools.every(v => v.perReplica !== null && v.perReplica !== undefined) &&
      unique(s.pools.map(v => v.pool)) && !s.pools.some(v => v.pool === "lambda"));
    // Scope is pinned before any reads. The input declares instantaneous samples
    // or whole buckets; the original peak analyzer uses inclusive sample points.
    check(w && s.readings.samples && s.readings.samples.length <= 120 &&
      s.readings.ref === s.ref && w.start >= c.scope.start && w.end < c.scope.end &&
      w.end > w.start && (c.peakBasis !== "complete_buckets" || w.end + w.cadenceSeconds <= c.scope.end));
    check(s.readings.samples.every(v => v.at >= c.scope.start && v.at < c.scope.end &&
      (c.peakBasis !== "complete_buckets" || v.at + w.cadenceSeconds <= c.scope.end) &&
      s.pools.some(p => p.identifier === v.identifier && p.mode === v.mode && p.side === v.side)));
    check(s.readings.samples.some(v => v.at === w.end));
    const options = { scopeAlias: c.aws.scopeAlias, regionalTarget: { name: c.aws.targetName, alias: "target" } };
    check(awsMetrics[ids.lambda].config.safeParse(options).success);
    selection = { lambda: source(ids.lambda, options, c.aws.connection), pool: source(ids.pool, s) };
    queries = { lambda: { proposed: p.baseReservation + p.nRequested * p.slotsPerWorker, floor: p.regionalFloor }, pool: {} };
    plan = { planRevision: p.planRevision, bindingAttested: p.bindingAttested, effectiveFrom: p.effectiveFrom,
      limitsStableSince: p.limitsStableSince, nRequested: p.nRequested, slotsPerWorker: p.slotsPerWorker,
      regionalFloor: p.regionalFloor, baseReservation: p.baseReservation, validUntil: p.validUntil,
      maxAgeSeconds: p.maxAgeSeconds, maxCollectionSkewSeconds: p.maxCollectionSkewSeconds,
      scopeBinding: true, limitsStable: true, simultaneousAdditiveDemand: true, peakCoverageExpected: true,
      selectedPoolKeys: s.pools.map(v => v.pool).sort() };
  } else {
    const { databases, accountAlias, connection } = c.aws;
    check(["id","name","resourceId"].every(k => unique(databases.map(d => d[k]))));
    check(c.cpuDayStart % 86400 === 0 && c.storageAsOf % 60 === 0 &&
      c.cpuDayStart >= c.scope.start && c.cpuDayStart + 86400 <= c.storageAsOf + 60 &&
      c.storageAsOf - 120 >= c.scope.start && c.storageAsOf + 60 <= c.scope.end &&
      databases.every(d => d.stableSince <= c.cpuDayStart && d.stableSince <= c.storageAsOf - 120));
    check(c.cost ? databases.every(d => d.tagValue !== undefined) && unique(databases.map(d => d.tagValue))
      : databases.every(d => d.tagValue === undefined));
    const common = { account: accountAlias, databases: databases.map(({tagValue,...d}) => d) };
    const cpu = { ...common, start: c.cpuDayStart, ...(c.cost ? {
      databases, exclusiveAllocationTag: c.cost.exclusiveAllocationTag, acceptCostExplorerCharges: true,
    } : { mode: "usage_only" }) };
    const storage = { ...common, asOf: c.storageAsOf };
    check(awsRecords[ids.cpu].config.safeParse(cpu).success && awsRecords[ids.storage].config.safeParse(storage).success);
    selection = { cpu: source(ids.cpu, cpu, connection), storage: source(ids.storage, storage, connection) };
    policy = c.policy;
    queries = { cpu: {}, storage: { thresholdPercent: policy.thresholdPercent, horizonSeconds: policy.horizonSeconds } };
  }
  return { c, selection, queries, plan, policy, selectionDigest: hash(c) };
}
export function efficiencyPlan(raw) {
  const p = prepare(raw);
  return {
    version: 1, experimental: true, question: p.c.question, scope: p.c.scope,
    collection: Object.values(p.selection).map(s => s.id),
    providerAccess: "not_checked", costExplorerOptIn: !!p.c.cost, selectionDigest: p.selectionDigest,
    limits: { readsPerSource: 32, sourceSeconds: 60, totalSeconds: 180, concurrency: 2, retries: 0 },
  };
}
const allowedFailures = new Set(["access_denied","not_configured","not_found","rate_limited","timeout","read_limit",
  "response_too_large","invalid_response","upstream_failed","invalid_observation","invalid_config",
  "scope_mismatch","evidence_stale","evidence_mismatch","invalid_evidence"]);
async function collectOne(entry, query, dependencies, clock, signal) {
  let normalized, captureCount = 0;
  const from = clock();
  try {
    const { registry } = await collectBatch({ version: 1, bindScope: true, sources: [entry] }, {
      ...dependencies, signal, maxWorkers: 1,
      onValidatedObservation(id, data) {
        if (id !== entry.id || ++captureCount !== 1) throw new CollectionFailure("invalid_observation");
        normalized = data;
      },
    });
    const tool = [...registry.values()][0];
    if (registry.size !== 1 || !tool || tool.id !== entry.id || captureCount !== 1) throw new CollectionFailure("invalid_observation");
    const result = await tool.invoke(query, signal);
    if (result.isError || !result.structuredContent?.findings) throw new CollectionFailure("invalid_observation");
    const f = result.structuredContent.findings;
    if (!f.answer || !f.query || !sha.safeParse(f.sourceSha256).success) throw new CollectionFailure("invalid_observation");
    // Fixed-task evidence has its own validated hash over options and answer.
    if (entry.id !== ids.pool && hash(normalized) !== f.sourceSha256) throw new CollectionFailure("invalid_observation");
    // Schema parsing can reorder object keys (not array items). Match the validated
    // task binder semantics; a changed value, missing field or different digest still fails.
    if (entry.id === ids.pool && (normalized.sourceSha256 !== f.sourceSha256 ||
      !isDeepStrictEqual(normalized.answer, f.answer))) throw new CollectionFailure("invalid_observation");
    const through = clock();
    if (through < from || through >= tool.snapshot.validUntil) throw new CollectionFailure("evidence_stale");
    return { id: entry.id, answer: f.answer, query: f.query, digest: f.sourceSha256,
      name: tool.descriptor.name, normalized, from, through, startedAt: tool.snapshot.startedAt };
  } catch (e) {
    return { id: entry.id, error: signal.aborted ? "timeout" : e instanceof CollectionFailure && allowedFailures.has(e.code) ? e.code : "invalid_observation", from, through: clock() };
  }
}

const state = z.enum(["supported","inconclusive","invalid"]);
const threshold = obj({ earliest: time.or(z.int().min(0).max(8_640_000_000_000)), latest: z.int().min(0).max(8_640_000_000_000) });
const scopeReport = obj({ service: alias, environment: alias, caseId: alias, start: time, end: time, observedAt: time, selectionDigest: sha });
const capAnswer = obj({
  state, reason: alias, decision: z.enum(["hold_plan","review_smaller_plan","arithmetically_feasible"]).nullable(),
  maxAdditionalWorkers: units.nullable(), recommendedAdditionalWorkers: units.nullable(), costImpactMinor: z.null(),
  observedBlockers: z.array(alias).max(9), gaps: z.array(alias).max(12).optional(), requestedWorkers: units.optional(),
  baseFits: z.boolean().optional(), blockers: z.array(alias).max(9).optional(), limiting: z.array(alias).max(9).optional(),
  limits: z.array(obj({key: alias, margin: signed, demand: units, unit: z.enum(["execution_slots","connections"]),
    bound: units, deficit: signed})).max(9).optional(),
  deficits: obj({lambdaSlots: signed, poolConnections: z.record(alias,signed)}).optional(),
  alternatives: z.array(obj({changeOnly: alias, remainingBlockers: z.array(alias).max(8)})).max(9).optional(),
});
const rdsAnswer = obj({
  state, reason: alias, decision: z.literal("prioritize_reviews").nullable(), savingsMinor: z.null(),
  rows: z.array(obj({ key: alias, decision: z.enum(["storage_first","review_storage_uncertainty","economic_review","no_low_cpu_signal","inconclusive"]),
    thresholdSeconds: threshold.nullable(), attributedCostMinor: money.nullable(), leadTimeAtRisk: z.boolean().nullable(),
    meanCpuBps: z.int().min(0).max(10000).optional(), freeMiB: units.optional(), capacityMiB: units.optional(),
    ageSeconds: units.optional(), flags: z.array(z.enum(["gp2","older_family"])).max(2).optional(),
  })).max(8).optional(),
  queues: obj({ storage: z.array(alias), uncertainty: z.array(alias), economic: z.array(alias), noLowCpu: z.array(alias), inconclusive: z.array(alias) }).optional(),
  monetaryRank: z.enum(["complete","partial","unavailable"]).optional(),
  monetaryRankScope: z.literal("selected_resource_tagged_costs_only"),
  observedBlockers: z.array(obj({key: alias, kind: z.literal("storage_threshold_observed"), freeMiB: units, capacityMiB: units})).max(8).optional(),
  gaps: z.array(obj({key: alias, reason: alias})).max(8).optional(),
});
const sample = obj({ at: time, capacityMiB: units, freeMiB: units.nullable() });
// Exact replay inputs, stripped of resource identifiers and credentials by normalize().
// Source digests identify the upstream observations; they are not a proof of authenticity.
const reviewTransport = obj({ lambda: alias.optional(), pool: alias.optional(), cpu: alias.optional(), storage: alias.optional() });
const capacityReview = obj({
  plan: obj({ planRevision: alias, bindingAttested: z.literal(true), effectiveFrom: time, limitsStableSince: time,
    nRequested: units, slotsPerWorker: units, regionalFloor: units,
    baseReservation: units, validUntil: time, maxAgeSeconds: units, maxCollectionSkewSeconds: units,
    scopeBinding: z.boolean(), limitsStable: z.boolean(), simultaneousAdditiveDemand: z.boolean(),
    peakCoverageExpected: z.boolean(), selectedPoolKeys: z.array(alias).min(1).max(8) }),
  execution: obj({ current: z.union([units,z.literal("unconfigured"),z.null()]), proposed: units,
    change: signed.nullable(), projectedUnreserved: signed.nullable(), margin: signed.nullable(),
    reason: alias, complete: z.boolean(), scopeMatch: z.boolean(), observedAt: time,
    collectedFrom: time, collectedThrough: time }).nullable(),
  pools: z.array(obj({ key: alias, pool: alias, mode: z.enum(["transaction","session"]), side: z.enum(["client","server"]),
    capacity: units.nullable(), usedLatest: units.nullable(), peakUsed: units.nullable(), missingSamples: units,
    reserve: units, perReplica: units.nullable(), readAt: time, peakStart: time, peakEnd: time, cadenceSeconds: units,
    expectedSamples: units, peakBasis: z.enum(["instantaneous","complete_buckets"]),
    complete: z.boolean(), scopeMatch: z.boolean(), usageSource: z.literal("host_supplied"),
    collectedFrom: time, collectedThrough: time })).max(8).nullable(),
  transport: reviewTransport,
});
const coverage = z.enum(["complete","partial","unavailable"]);
const rdsReview = obj({
  scopeBinding: z.boolean(), bindingAttested: z.literal(true), policy: rdsPolicy, selectedDbKeys: z.array(alias).min(1).max(8),
  costEvidence: obj({ requested: z.boolean(), tagValueExclusivityAttested: z.boolean(),
    attributionScope: z.literal("selected_resource_tagged_lines_only"),
    status: z.enum(["not_requested","collection_unavailable","billing_unavailable","billing_partial","inventory_incomplete",
      "period_mismatch","charge_conflict","currency_unsupported","direct_attribution_incomplete","attribution_not_exclusive","complete_direct_tagged"]),
    billingState: coverage, inventoryState: coverage, periodMatches: z.boolean(), currency: z.string().length(3).nullable(),
    sharedCostCoverage: z.literal("not_collected"), unattributedCostCoverage: z.literal("not_collected"),
    sharedMinor: z.null(), unattributedMinor: z.null(), sharedIds: z.array(alias).max(0), conflictIds: z.array(alias).max(64) }),
  dbs: z.array(obj({ key: alias, identityMatch: z.boolean(), identityBasis: z.enum(["pinned_resource_id","unverified"]),
    stable: z.boolean(), stableSince: time,
    flags: z.array(z.enum(["gp2","older_family"])).max(2),
    cpu: obj({ meanBps: z.int().min(0).max(10000).nullable(), complete: z.boolean(), periodStart: time, periodEnd: time }).nullable(),
    storage: obj({ intervalSeconds: units, asOf: time, complete: z.boolean(), samples: z.array(sample).max(3) }).nullable(),
    cost: obj({ directMinor: money.nullable(), currency: z.literal("USD"), basis: z.literal("unblended_cost"),
      attributionScope: z.literal("selected_resource_tagged_lines_only"),
      periodStart: time, periodEnd: time, complete: z.boolean(), exclusive: z.boolean() }).nullable(),
  })).max(8),
  transport: reviewTransport,
});
const evidence = obj({ sourceId: z.string().max(80), role: z.enum(["lambda","pool","cpu","storage"]),
  origin: z.enum(["provider_api","provider_api_plus_host_input"]), name: alias.nullable(),
  sourceSha256: sha.nullable(), querySha256: sha.nullable(), from: time, through: time,
  state: z.enum(["available","unavailable"]), reason: alias.nullable(), scopeDigest: sha,
  path: z.array(z.string().max(100)).max(4),
  // Bounded aliases and measurements only, no native provider names or raw reply bodies.
  storageSamples: z.array(obj({ key: alias, samples: z.array(sample).max(3) })).max(8).optional(),
});
function toEvidence(role, r, entry) {
  return { sourceId: entry.id, role, origin:role==="pool"?"provider_api_plus_host_input":"provider_api",
    name: r.name ?? null, sourceSha256: r.digest ?? null,
    querySha256: r.query ? hash(r.query) : null, from: r.from, through: r.through,
    state: r.error ? "unavailable" : "available", reason: r.error ?? null, scopeDigest: hash(entry),
    path: role === "storage" ? ["normalized.readings","findings.answer.volumes","findings.query"] :
      role === "cpu" ? ["findings.answer.instances","findings.query"] :
      role === "pool" ? ["host_input.readings","findings.answer.pools","findings.answer.peak.pools"] : ["findings.answer","findings.query"],
    ...(role === "storage" && !r.error ? { storageSamples: r.normalized.volumes.map(key => ({
      key, samples: r.normalized.readings.filter(s => s.volume === key).map(({at,capacityMiB,freeMiB}) => ({at,capacityMiB,freeMiB})),
    })) } : {}),
  };
}
function normalize(p, records, now) {
  const { c, selectionDigest } = p;
  const scope = { ...c.scope, observedAt: now, selectionDigest };
  const transport = Object.fromEntries(Object.entries(records).filter(([,v]) => v.error).map(([k,v]) => [k,v.error]));
  if (c.question === names.capacity) {
    const { lambda: l, pool: b } = records, a = l.answer, f = b.answer;
    const execution = l.error ? null : { current:a.current, proposed:l.query.proposed, change:a.change,
      projectedUnreserved:a.projectedUnreserved, margin:a.margin, reason:a.reason,
      complete:l.normalized.coverage === "complete", scopeMatch:l.query.functionAlias === "target" &&
        l.query.proposed === p.queries.lambda.proposed && l.query.floor === p.queries.lambda.floor &&
        l.normalized.scopeAlias === c.aws.scopeAlias,
      observedAt:l.normalized.capturedAt, collectedFrom:l.from, collectedThrough:l.through };
    const pools = b.error ? null : c.supabase.pools.map(config => {
      const row=f.pools.find(v => v.pool===config.pool), peak=f.peak?.pools.find(v => v.pool===config.pool);
      return { key:config.pool, pool:config.pool, mode:config.mode, side:config.side,
        capacity:row?.capacity??null, usedLatest:row?.used??null, peakUsed:peak?.peakUsed??null,
        missingSamples:peak?.missingSamples??576, reserve:config.reserve, perReplica:config.perReplica,
        readAt:f.measuredAt, peakStart:f.peak?.start??c.supabase.peakWindow.start, peakEnd:f.peak?.end??c.supabase.peakWindow.end,
        cadenceSeconds:c.supabase.peakWindow.cadenceSeconds, expectedSamples:f.peak?.expectedSamples??0, peakBasis:c.peakBasis,
        complete:!!row&&!!peak&&f.peak.stale===false,
        scopeMatch:!!row&&row.mode===config.mode&&row.side===config.side&&row.reserve===config.reserve&&row.perReplica===config.perReplica&&
          f.requested===c.plan.nRequested&&f.maxAgeSeconds===c.plan.maxAgeSeconds&&
          f.peak?.start===c.supabase.peakWindow.start&&f.peak?.end===c.supabase.peakWindow.end&&
          f.peak?.cadenceSeconds===c.supabase.peakWindow.cadenceSeconds,
        usageSource:"host_supplied", collectedFrom:b.from, collectedThrough:b.through };
    });
    return {scope,plan:p.plan,execution,pools,transport};
  }
  const {cpu,storage}=records, a=cpu.error?null:cpu.answer, b=storage.error?null:storage.answer;
  const costStatus = !c.cost ? "not_requested" : cpu.error ? "collection_unavailable" :
    a.billing==="unavailable" ? "billing_unavailable" : a.billing==="partial" ? "billing_partial" :
    a.inventory!=="complete" ? "inventory_incomplete" : !a.periodMatches ? "period_mismatch" :
    a.conflictIds.length ? "charge_conflict" : a.currency!=="USD" ? "currency_unsupported" :
    a.sharedMinor!==0 || a.unattributedMinor!==0 ? "attribution_not_exclusive" :
    c.aws.databases.some(d=>a.instances.find(i=>i.id===d.id)?.directMinor===null) ? "direct_attribution_incomplete" :
    "complete_direct_tagged";
  const costEvidence = {
    requested:!!c.cost, tagValueExclusivityAttested:c.cost?.tagValueExclusivityAttested===true,
    attributionScope:"selected_resource_tagged_lines_only", status:costStatus,
    billingState:cpu.error?"unavailable":a.billing,
    inventoryState:cpu.error?"unavailable":a.inventory, periodMatches:!cpu.error&&a.periodMatches,
    currency:cpu.error?null:a.currency, sharedCostCoverage:"not_collected", unattributedCostCoverage:"not_collected",
    sharedMinor:null, unattributedMinor:null, sharedIds:[], conflictIds:cpu.error?[]:a.conflictIds,
  };
  const dbs=c.aws.databases.map(d => {
    const row=a?.instances.find(i => i.id===d.id), v=b?.volumes.find(i=>i.volume===d.id);
    const storageOk=!!v&&storage.normalized.coverage==="complete"&&storage.normalized.account===c.aws.accountAlias&&storage.query.asOf===c.storageAsOf;
    const cpuOk=!!row&&a.periodMatches&&a.inventory==="complete"&&a.account===c.aws.accountAlias&&row.cpuState==="observed"&&
      cpu.query.start===c.cpuDayStart&&cpu.query.end===c.cpuDayStart+86400;
    const identityMatch=!!row||!!v;
    return {key:d.id, identityMatch, identityBasis:identityMatch?"pinned_resource_id":"unverified",
      stable:d.stableSince<=c.cpuDayStart&&d.stableSince<=c.storageAsOf-120, stableSince:d.stableSince, flags:row?.flags??[],
      cpu: cpu.error?null:{meanBps:row?.meanCpuBps??null,complete:cpuOk,periodStart:c.cpuDayStart,periodEnd:c.cpuDayStart+86400},
      storage:storage.error?null:{intervalSeconds:storage.normalized.intervalSeconds,asOf:c.storageAsOf,complete:storageOk,
        samples:storage.normalized.readings.filter(s=>s.volume===d.id).map(({at,capacityMiB,freeMiB})=>({at,capacityMiB,freeMiB}))},
      cost:c.cost&&row&&row.directMinor!==null&&a.billing==="complete"&&a.inventory==="complete"&&a.periodMatches&&a.conflictIds.length===0&&
        a.sharedMinor===0&&a.unattributedMinor===0&&a.currency==="USD"?{directMinor:row.directMinor,currency:a.currency,
          basis:"unblended_cost",attributionScope:"selected_resource_tagged_lines_only",periodStart:c.cpuDayStart,
          periodEnd:c.cpuDayStart+86400,complete:true,exclusive:true}:null,
    };
  });
  return {scope,scopeBinding:true,bindingAttested:true,policy:p.policy,costEvidence,
    selectedDbKeys:c.aws.databases.map(d=>d.id),dbs,transport};
}
const hypotheses = {
  capacity: ["Demand per worker is a declared maximum, not a measurement.","Regional reserved slots are not runtime throughput; pool peaks are sampled, not guaranteed maxima.","Shared consumer growth or non-additive demand can invalidate the plan."],
  rds: ["Low daily mean CPU can hide peaks, memory, I/O or failover demand.","Three minute averages do not establish future storage behavior.","Attributed historical cost is not incremental savings."],
};
function nextCheck(kind, answer) {
  if (answer.state !== "supported") return "Review the reported scoped evidence gap and collect a fresh authorized snapshot before drawing a composite conclusion.";
  if (kind==="capacity") return answer.decision==="arithmetically_feasible" ?
    "Review the proposed count and verify workload demand and performance before approving any expansion." :
    "Review the independent limiting axes and the declared margins; do not apply an infrastructure change.";
  return "Review the storage and uncertainty queues first. For economic review, verify CPU peaks, memory, I/O, latency and workload requirements; obtain incremental cost evidence separately.";
}
export async function investigateEfficiency(raw, dependencies = {}) {
  const p=prepare(raw);
  const clock=()=>Math.floor((dependencies.clock??Date.now)()/1000);
  const nowBefore=clock();
  check(p.c.scope.end<=nowBefore);
  if(p.plan)check(nowBefore<p.plan.validUntil);
  const deadline=AbortSignal.timeout(180000);
  const signal=dependencies.signal?AbortSignal.any([dependencies.signal,deadline]):deadline;
  // Each source is a one-entry session: a failed required read cannot silently
  // discard the independently valid witness from the other source.
  const records=Object.fromEntries(await Promise.all(Object.entries(p.selection).map(async ([role,entry])=>[
    role,await collectOne(entry,p.queries[role],dependencies,clock,signal),
  ])));
  const now=clock();
  const normalized=normalize(p,records,now);
  const kind=p.c.question===names.capacity?"capacity":"rds";
  const answer=kind==="capacity"?capacity(normalized):rds(normalized);
  const {scope: replayScope,...reviewInput}=normalized;
  const report={version:1,experimental:true,candidate:kind==="capacity"?"EFF-03":"EFF-02",scope:replayScope,
    answer,reviewInput,evidence:Object.entries(records).map(([role,r])=>toEvidence(role,r,p.selection[role])),
    limitations:hypotheses[kind],nextCheck:nextCheck(kind,answer),causality:"not_established"};
  const findings=obj({ version:z.literal(1), experimental:z.literal(true), candidate:z.enum(["EFF-03","EFF-02"]),scope:scopeReport,
    answer:kind==="capacity"?capAnswer:rdsAnswer,reviewInput:kind==="capacity"?capacityReview:rdsReview,
    evidence:z.array(evidence).length(2),
    limitations:z.array(z.string().max(300)).max(4),nextCheck:z.string().max(400),causality:z.literal("not_established") });
  // Validate before discovery: never publish a malformed or truncated result.
  check(findings.safeParse(report).success && Buffer.byteLength(JSON.stringify(report))<=17000);
  // Verify the public sanitized operands reproduce the exact answer before discovery.
  const replay={scope:report.scope,...report.reviewInput};
  check(isDeepStrictEqual(kind==="capacity"?capacity(replay):rds(replay),report.answer));
  const name=p.c.question;
  const tool=defineObservationTool({id:"efficiency/"+name,name,
    description:"Experimental checkout-only read-only decision. Host-bound scope; no changes. "+hypotheses[kind][0],
    input:obj({ detail:z.enum(["summary","evidence"]).default("summary") }),findings,
    async run(){return report;},
  });
  const freshUntil=kind==="capacity"?Math.min(p.plan.validUntil,now+p.plan.maxAgeSeconds,
    ...(normalized.execution?[normalized.execution.observedAt+p.plan.maxAgeSeconds+1]:[]),
    ...(normalized.pools??[]).flatMap(v=>[v.readAt+p.plan.maxAgeSeconds+1,v.peakEnd+p.plan.maxAgeSeconds+1]).filter(Number.isSafeInteger))
    :Math.min(now+p.policy.maxStorageAgeSeconds,p.c.storageAsOf+60+p.policy.maxStorageAgeSeconds+1,
      p.c.cpuDayStart+86400+p.policy.maxCpuAgeSeconds+1);
  return new Map([[name,{...tool,async invoke(args,signal){
    // A failed/inconclusive snapshot can report its gaps immediately; it must
    // not turn into a successful conclusion as time passes.
    const at=clock();
    if(at<now||at>=Math.max(now+1,freshUntil))return errorResult("snapshot_expired");
    return tool.invoke(args,signal);
  }}]]);
}
