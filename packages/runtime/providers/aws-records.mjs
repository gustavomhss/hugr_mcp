import { createHash } from "node:crypto";
import { z } from "zod";
import { latencyUnits as decimalUnits } from "./tasks/aws-metrics.mjs";
import { CollectionFailure } from "./transport.mjs";

const alias = z.string().regex(/^[A-Za-z][A-Za-z0-9_-]{0,23}$/);
const time = z.int().min(0).max(4102444799);
const day = 86400;
const iso = t => new Date(t * 1000).toISOString();
const distinct = (rows, key) => new Set(rows.map(row => row[key])).size === rows.length;
function check(ok) {
  if (!ok) throw new Error("Invalid or incomplete scoped AWS record");
}
function seconds(s) {
  check(z.iso.datetime({offset:true}).safeParse(s).success && Number.isFinite(Date.parse(s)));
  return Date.parse(s) / 1000;
}
function json(s) {
  try { return JSON.parse(s); } catch { check(false); }
}

const resolveByName = z.literal(true).optional();
const identity = z.string().regex(/^[a-f0-9]{64}$/).optional();
function pin(value, old) {
  const digest = createHash("sha256").update(value).digest("hex");
  check(!old || old.identity===digest);
  return digest;
}
const resourceId = z.string().regex(/^db-[A-Z0-9]{1,60}$/);
const db = z.strictObject({
  id: alias, name: z.string().regex(/^[a-z][a-z0-9-]{0,62}$/),
  resourceId:resourceId.optional(),
  stableSince: time.optional(),
});
const selected = (schema, limit) => z.array(schema).min(1).max(limit)
  .refine(rows => ["id","name"].every(k => distinct(rows,k)));

const tracking = {
  resolveByName,
  stableForWindow:z.literal(true).optional(),
  trackConfiguration:z.literal(true).optional(),
  stability:z.array(z.strictObject({id:alias,stableSince:time})).min(1).max(15).optional(),
};
function matches(rows, evidence, key) {
  return rows.length === evidence.length && distinct(evidence,key) &&
    rows.every(row => evidence.some(e => e[key] === row[key]));
}
function stabilityInput(o) {
  if (o.resolveByName ? o.databases.some(d=>d.resourceId!==undefined)
    : o.databases.some(d=>d.resourceId===undefined) || !distinct(o.databases,"resourceId")) return false;
  if (o.stableForWindow) return !o.stability && o.databases.every(d=>d.stableSince===undefined);
  return o.stability
    ? matches(o.databases,o.stability,"id") && o.databases.every(d=>d.stableSince===undefined)
    : o.databases.every(d=>d.stableSince!==undefined);
}
function stableRows(o,start) {
  return o.databases.map(d=>({...d,stableSince:o.stableForWindow
    ? start : d.stableSince ?? o.stability.find(s=>s.id===d.id).stableSince}));
}
const byId = (a,b) => a.id<b.id?-1:a.id>b.id?1:0;
const dbHistory = {
  evidenceFields:["stability"],
  historyKey:o=>o.trackConfiguration ? {
    account:o.account, tag:o.exclusiveAllocationTag??null,
    databases:o.databases.map(({stableSince,...target})=>target).sort(byId),
  } : null,
};
const observedDb = z.strictObject({
  id:alias, type:z.string().regex(/^db\.[a-z][a-z0-9]*\.[a-z0-9]+$/).max(64),
  storage:z.string().regex(/^[a-z0-9-]{1,16}$/), gib:z.int().positive().max(97656),
  otherAt:time.nullable(),identity,
});
// The most recent contrary observation invalidates even a repeated matching
// observation until the independently attested interval starts after it.
function guard(o,io) {
  if (!o.trackConfiguration) return {observe:()=>true,save:()=>{}};
  check(io.history);
  const prev = io.history.previous;
  const prior = prev ? z.array(observedDb).max(15).parse(prev.value) : [];
  if (prev) check(prev.at<=io.now && matches(o.databases,prior,"id") &&
    prior.every(p=>p.otherAt===null || p.otherAt<=prev.at));
  const next = [];
  return {
    observe(row,r) {
      const old = prior.find(p=>p.id===row.id);
      const {DBInstanceClass:type,StorageType:storage,AllocatedStorage:gib} = r;
      let wrongTag = false;
      if (o.exclusiveAllocationTag) {
        const tags = r.TagList?.filter(t=>t.Key===o.exclusiveAllocationTag);
        wrongTag = tags?.length!==1 || tags[0].Value!==row.tagValue;
      }
      const changed = old && (type!==old.type || storage!==old.storage || gib!==old.gib);
      const otherAt = wrongTag ? io.now : changed ? prev.at : old?.otherAt??null;
      const binding = o.resolveByName ? {identity:pin(r.DbiResourceId,old)} : {};
      next.push(observedDb.parse({id:row.id,type,storage,gib,otherAt,...binding}));
      return otherAt===null || otherAt<row.stableSince;
    },
    save:()=>io.history.save(next),
  };
}
const storageTime = (o,now) => o.asOf ?? (Math.floor(now/60)-o.lagMinutes)*60;
const costTime = (o,now) => o.start ?? (Math.floor(now/day)-o.lagDays)*day;

function verifyInstance(io,row,start,r) {
  check(r.DBInstanceIdentifier === row.name && resourceId.safeParse(r.DbiResourceId).success &&
    (row.resourceId===undefined || r.DbiResourceId===row.resourceId) &&
    r.DBInstanceArn === `arn:aws:rds:${io.region}:${io.accountId}:db:${row.name}` &&
    seconds(r.InstanceCreateTime) <= start && !r.DBClusterIdentifier &&
    !r.AdditionalStorageVolumes?.length && !r.PendingModifiedValues?.AllocatedStorage &&
    ["mysql","mariadb","postgres"].includes(r.Engine));
  return r;
}

async function* instancesFor(io,rows,start,byName) {
  check(rows.every(row=>row.stableSince<=start));
  if (byName) {
    const {Marker,DBInstances} = await io.aws("rds","describe-db-instances",{
      Filters:[{Name:"db-instance-id",Values:rows.map(row=>row.name)}],MaxRecords:20,
    });
    check(Marker===undefined && Array.isArray(DBInstances) && DBInstances.length===rows.length &&
      distinct(DBInstances,"DbiResourceId"));
    const resolved = rows.map(row=>[row,verifyInstance(io,row,start,
      DBInstances.find(r=>r.DBInstanceIdentifier===row.name) ?? {})]);
    yield* resolved;
    return;
  }
  for (const row of rows) {
    const result = await io.aws("rds","describe-db-instances",{DBInstanceIdentifier:row.name});
    check(result.Marker === undefined && Array.isArray(result.DBInstances) && result.DBInstances.length === 1);
    yield [row,verifyInstance(io,row,start,result.DBInstances[0])];
  }
}

async function points(io, name, metric, start, end, period) {
  const Unit = metric === "FreeStorageSpace" ? "Bytes" : "Percent";
  const r = await io.aws("cloudwatch","get-metric-statistics",{
    Namespace:"AWS/RDS", MetricName:metric, Dimensions:[{Name:"DBInstanceIdentifier",Value:name}],
    StartTime:iso(start), EndTime:iso(end), Period:period, Statistics:["Average","SampleCount"], Unit,
  });
  check(r.Label === metric && Array.isArray(r.Datapoints) && r.Datapoints.length <= (end-start)/period);
  const seen = new Set();
  return r.Datapoints.map(p => {
    const at = seconds(p.Timestamp);
    check(at >= start && at < end && (at-start)%period === 0 && !seen.has(at) &&
      p.Unit === Unit && Number.isFinite(p.Average) && p.Average >= 0 &&
      (Unit === "Bytes" || p.Average <= 100) && Number.isInteger(p.SampleCount) &&
      p.SampleCount > 0 && p.SampleCount <= period/60);
    seen.add(at);
    return {at, value:p.Average, samples:p.SampleCount};
  });
}

const storage = {
  ...dbHistory,
  config:z.strictObject({...tracking,account:alias,databases:selected(db,15),
    asOf:time.multipleOf(60).optional(),lagMinutes:z.int().min(1).max(20158).optional(),
  }).refine(stabilityInput).refine(o=>(o.asOf===undefined)!==(o.lagMinutes===undefined)),
  scope:(o,now)=>({asOf:storageTime(o,now)}),
  async collect(o,io) {
    const {account} = o, asOf = storageTime(o,io.now);
    const history = guard(o,io);
    let coverage = "complete";
    const start = asOf-120;
    const databases = stableRows(o,start);
    check(start >= io.now-14*day && asOf+60 <= io.now);
    const readings = [];
    for await (const [row,r] of instancesFor(io,databases,start,o.resolveByName)) {
      if (!history.observe(row,r)) { coverage="partial"; continue; }
      check(Number.isInteger(r.AllocatedStorage) && r.AllocatedStorage > 0);
      const data = await points(io,row.name,"FreeStorageSpace",start,asOf+60,60);
      for (const {at,value} of data) readings.push({
        volume:row.id, at, capacityMiB:r.AllocatedStorage*1024, freeMiB:Math.floor(value/1048576),
      });
    }
    history.save();
    return {account,coverage,intervalSeconds:60,volumes:databases.map(d=>d.id),readings};
  },
};

// All 24 hours have equal weight. Sum decimal percentages before rounding to
// basis points so even an exact half survives any CloudWatch response order.
function meanCpuBps(points) {
  const sum = points.reduce((n,p)=>n+decimalUnits(p.value),0n);
  const divisor = BigInt(points.length)*decimalUnits(1);
  return Number((sum*100n+divisor/2n)/divisor);
}

const costWindow = {
  ...tracking,account:alias,start:time.multipleOf(day).optional(),lagDays:z.int().min(1).max(61).optional(),
};
const cost = {
  ...dbHistory,
  config:z.union([z.strictObject({
    ...costWindow,acceptCostExplorerCharges:z.literal(true),
    exclusiveAllocationTag:z.string().regex(/^[A-Za-z][A-Za-z0-9_-]{0,63}$/),
    databases:selected(db.extend({tagValue:alias}),10).refine(rows=>distinct(rows,"tagValue")),
  }),z.strictObject({
    ...costWindow,mode:z.literal("usage_only"),databases:selected(db,10),
  })]).refine(stabilityInput).refine(o=>(o.start===undefined)!==(o.lagDays===undefined)),
  scope:(o,now)=>({start:costTime(o,now),end:costTime(o,now)+day}),
  async collect(o,io) {
    const {account,exclusiveAllocationTag} = o, start = costTime(o,io.now), databases = stableRows(o,start);
    const usageOnly = o.mode==="usage_only";
    const history = guard(o,io);
    let inventory = "complete";
    const end = start+day;
    check(end <= io.now && start >= io.now-62*day);
    const TimePeriod = {Start:iso(start).slice(0,10),End:iso(end).slice(0,10)};
    const instances = [], charges = [], cpu = [];
    let usage = "complete", estimated = false, billingUnavailable = usageOnly;
    for await (const [row,r] of instancesFor(io,databases,start,o.resolveByName)) {
      if (!history.observe(row,r)) {
        inventory = usage = "partial";
        instances.push({id:row.id,storage:null,family:null});
        continue;
      }
      const family = /^db\.([a-z][a-z0-9]*)\.[a-z0-9]+$/.exec(r.DBInstanceClass)?.[1];
      check(family && typeof r.StorageType === "string");
      instances.push({id:row.id,storage:r.StorageType,family});
      const data = await points(io,row.name,"CPUUtilization",start,end,3600);
      if (data.length === 24 && data.every(p=>p.samples === 60))
        cpu.push({id:row.id,meanBps:meanCpuBps(data)});
      else usage = "partial";
      if (billingUnavailable) continue;
      check(o.acceptCostExplorerCharges===true);
      try {
        const dimension = (Key,value) => ({Dimensions:{Key,Values:[value]}});
        const result = await io.aws("ce","get-cost-and-usage",{
          TimePeriod, Granularity:"DAILY", Metrics:["UnblendedCost"],
          Filter:{And:[dimension("LINKED_ACCOUNT",io.accountId),dimension("REGION",io.region),
            dimension("SERVICE","Amazon Relational Database Service"),
            {Tags:{Key:exclusiveAllocationTag,Values:[row.tagValue],MatchOptions:["EQUALS","CASE_SENSITIVE"]}}]},
        });
        check(result.NextPageToken === undefined && Array.isArray(result.ResultsByTime) && result.ResultsByTime.length === 1);
        const period = result.ResultsByTime[0], amount = period.Total?.UnblendedCost;
        check(period.TimePeriod?.Start === TimePeriod.Start && period.TimePeriod.End === TimePeriod.End &&
          typeof period.Estimated === "boolean" && amount?.Unit === "USD" &&
          typeof amount.Amount === "string" && /^\d{1,11}(?:\.\d{1,32})?$/.test(amount.Amount));
        if (period.Estimated) estimated = true;
        const [whole, fraction=""] = amount.Amount.split(".");
        const mills = Number(fraction.padEnd(3,"0").slice(0,3));
        // Zero is an observed value; absence of a line is not equivalent to zero spend.
        charges.push({id:row.id,members:[row.id],minor:Number(whole)*100+Math.round(mills/10)});
      } catch (error) {
        if (error instanceof CollectionFailure) {
          billingUnavailable = true;
          continue;
        }
        throw error;
      }
    }
    history.save();
    const billing = billingUnavailable ? "unavailable" : estimated ? "partial" : inventory;
    return {account,start,end,currency:"USD",inventory,billing,usage,instances,charges,cpu,
      ...(usage==="partial" ? {completeCpuIds:cpu.map(r=>r.id)} : {})};
  },
};

const sameStart = rows => new Set(rows.map(r=>r.startsAt)).size === 1;
const cycleFields = {cycle:alias,startsAt:time,dueAt:time};
const ordered = c=>c.startsAt<=c.dueAt;
const schedule = z.strictObject({item:alias,...cycleFields}).refine(ordered);
const secretTarget = z.strictObject({
  item:alias,
  name:z.string().regex(/^[A-Za-z0-9/_+=.@-]{1,256}$/).optional(),
  arn:z.string().regex(/^arn:aws:secretsmanager:[a-z0-9-]+:\d{12}:secret:[A-Za-z0-9/_+=.@-]{1,512}-[A-Za-z0-9]{6}$/).optional(),
});
const inlineTarget = secretTarget.extend(cycleFields).refine(ordered);
const savedCycle = z.strictObject({...cycleFields,last:time.nullable()}).refine(ordered);
const savedRotation = z.strictObject({
  item:alias,identity,current:savedCycle,prior:savedCycle.nullable(),
}).refine(r=>!r.prior || (r.prior.cycle!==r.current.cycle && r.prior.startsAt<r.current.startsAt &&
  r.prior.dueAt<r.current.startsAt && (r.prior.last===null || r.prior.last<r.current.startsAt)));
// A later DescribeSecret can still report a completion in the adjacent cycle.
// Only a fresh read can establish coverage when the rollover read was missing.
function reconcilePrior(prior,last) {
  if (!prior || last===null || last>prior.dueAt) return prior;
  if (prior.last!==null && prior.last>=prior.startsAt) check(prior.last===last);
  return {...prior,last};
}
function advance(old,current,at) {
  if (!old) return {current,prior:null};
  const prev = old.current;
  check(prev.startsAt<=at && (prev.last===null || prev.last<=at));
  if (current.last!==null && prev.last!==null) check(current.last>=prev.last);
  if (current.startsAt===prev.startsAt) {
    check(current.cycle===prev.cycle && current.dueAt===prev.dueAt);
    // Older checkpoints could retain a delayed completion only in current.last.
    // A carried date before the prior start is only a lower bound.
    let prior = old.prior;
    if (prior && prev.last!==null && prev.last>=prior.startsAt) prior = reconcilePrior(prior,prev.last);
    prior = reconcilePrior(prior,current.last);
    // Missing metadata never erases the last witnessed completion.
    current.last ??= prev.last;
    if (prev.last!==null && prev.last>=prev.startsAt) check(current.last===prev.last);
    return {current,prior};
  }
  check(current.startsAt>at && current.cycle!==prev.cycle && current.cycle!==old.prior?.cycle &&
    prev.dueAt<current.startsAt);
  // Keep adjacent schedules even when a newer rotation obscures the earlier cycle.
  let prior = null;
  if (prev.dueAt+1===current.startsAt) {
    const witnessed = prev.last!==null && prev.last>=prev.startsAt;
    prior = reconcilePrior(witnessed ? prev : {...prev,last:null},current.last);
  }
  // Preserve the last known lower bound across unavailable rollover reads.
  current.last ??= prev.last;
  return {current,prior};
}
const rotation = {
  evidenceFields:["calendar"],
  historyKey:o=>o.trackRotations ? {
    account:o.account,targets:o.secrets.map(({item,...target})=>({id:item,...(o.resolveByName?{name:target.name}:{arn:target.arn})})).sort(byId),
  } : null,
  config:z.strictObject({
    resolveByName,account:alias,singleRotationPerCycle:z.literal(true),trackRotations:z.literal(true).optional(),
    secrets:z.array(z.union([inlineTarget,secretTarget])).min(1).max(30)
      .refine(a=>distinct(a,"item")),
    calendar:z.array(schedule).min(1).max(30).optional(),
    commonCycle:z.strictObject(cycleFields).refine(ordered).optional(),
  }).refine(o=>o.resolveByName
    ? distinct(o.secrets,"name") && o.secrets.every(s=>s.name!==undefined && s.arn===undefined)
    : distinct(o.secrets,"arn") && o.secrets.every(s=>s.arn!==undefined && s.name===undefined))
    .refine(o=>o.commonCycle ? !o.calendar && o.secrets.every(s=>s.cycle===undefined)
    : o.calendar ? matches(o.secrets,o.calendar,"item") &&
    o.secrets.every(s=>s.cycle===undefined) && sameStart(o.calendar)
    : o.secrets.every(s=>s.cycle!==undefined) && sameStart(o.secrets))
    .refine(o=>!o.trackRotations || o.secrets.length<=24),
  scope:(_,now)=>({asOf:now}),
  async collect({account,secrets,calendar,commonCycle,trackRotations},io) {
    const records = [], cycles = [], next = [];
    if (trackRotations) check(io.history);
    const prev = trackRotations && io.history.previous;
    const prior = prev ? z.array(savedRotation).max(24).parse(prev.value) : [];
    if (prev) check(prev.at<=io.now && matches(secrets,prior,"item") && sameStart(prior.map(p=>p.current)));
    for (const {arn,name,...inline} of secrets) {
      const {item,...cycle} = commonCycle ? {item:inline.item,...commonCycle}
        : calendar?.find(c=>c.item===inline.item) ?? inline;
      const prefix = `arn:aws:secretsmanager:${io.region}:${io.accountId}:secret:`;
      check((!arn || arn.startsWith(prefix)) && cycle.startsAt<=io.now);
      const r = await io.aws("secretsmanager","describe-secret",{SecretId:arn??name});
      check(arn ? r.ARN===arn : r.Name===name && typeof r.ARN==="string" &&
        r.ARN.slice(0,-7)===prefix+name && /^-[A-Za-z0-9]{6}$/.test(r.ARN.slice(-7)));
      check(!r.DeletedDate && seconds(r.CreatedDate)<=cycle.startsAt);
      let last = null;
      if (r.RotationEnabled===true && r.LastRotatedDate!=null) {
        last = Math.floor(seconds(r.LastRotatedDate));
        check(last<=io.now && last>=Math.floor(seconds(r.CreatedDate)));
      }
      const old = prior.find(p=>p.item===item);
      const binding = name && trackRotations ? {identity:pin(r.ARN,old)} : {};
      const state = advance(old,{...cycle,last},prev?.at);
      next.push({item,...state,...binding});
      function add({last,...window},id,known) {
        cycles.push({item,...window,history:known?"complete":"partial"});
        if (last!==null && last>=window.startsAt) records.push({id,item,cycle:window.cycle,completedAt:last});
      }
      add(state.current,trackRotations?"current"+next.length:item,last!==null);
      if (state.prior) add(state.prior,"prior"+next.length,state.prior.last!==null);
    }
    if (trackRotations) io.history.save(next);
    const coverage = cycles.every(c=>c.history==="complete") ? "complete" : "partial";
    return {account,calendar:"complete",cycles,history:{
      from:Math.min(...cycles.map(c=>c.startsAt)),through:io.now,coverage,records,
    }};
  },
};

// Document comparison is local. Only opaque labels survive the projection.
const atom = z.string().min(1).max(2048);
const values = z.union([atom,z.array(atom).min(1).max(128)]).transform(x=>[...new Set([x].flat())].sort());
const mapping = z.record(atom,values).refine(m=>Object.keys(m).length>0);
const condition = z.record(atom,mapping).refine(m=>Object.keys(m).length>0);
const fields = {
  Sid:z.string().regex(/^[a-zA-Z0-9]{1,128}$/),Effect:z.enum(["Allow","Deny"]),
  Action:values,Condition:condition.optional(),
};
function document(scope) {
  const statement = z.strictObject({...fields,...scope});
  return z.strictObject({
    Version:z.literal("2012-10-17"),
    Statement:z.union([statement,z.array(statement).min(1).max(12)])
      .transform(s=>[s].flat()).refine(rows=>distinct(rows,"Sid")),
  });
}
const permissions = document({Resource:values});
const trust = document({Principal:z.union([z.literal("*"),mapping])});
function decode(schema,raw) {
  try {
    if (typeof raw==="string") raw=json(raw.trimStart().startsWith("{")?raw:decodeURIComponent(raw));
    return schema.parse(raw);
  } catch { check(false); }
}
function canonical(value) {
  if (Array.isArray(value)) return value.map(canonical);
  if (typeof value!=="object") return value;
  return Object.entries(value).sort(([a],[b])=>a<b?-1:a>b?1:0).map(([k,v])=>[k,canonical(v)]);
}
const roleIdentifier = z.string().regex(/^AROA[A-Z0-9]{12,64}$/);
const roleTarget = {
  scopeAlias:alias,roleAlias:alias,roleName:z.string().regex(/^[\w+=,.@-]{1,64}$/),
  resolveByName,roleId:roleIdentifier.optional(),
};
const approvedTrust = z.strictObject({id:alias.refine(s=>s!=="current"),at:time,trust});
const roleReview = {
  evidenceFields:["approved"],
  config:z.union([z.strictObject({
    ...roleTarget,
    inlinePolicy:z.string().regex(/^[\w+=,.@-]{1,128}$/),
    approved:approvedTrust.extend({permissions}),
  }),z.strictObject({
    ...roleTarget,mode:z.literal("trust_only"),approved:approvedTrust,
  })]).refine(o=>Boolean(o.resolveByName)===(o.roleId===undefined)),
  scope:({roleAlias,approved})=>({roleAlias,approvedRevision:approved.id}),
  async collect({scopeAlias,roleAlias,roleName,roleId,inlinePolicy,approved,mode},io) {
    check(approved.at<=io.now);
    const readRole = async () => {
      const {Role:r} = await io.aws("iam","get-role",{RoleName:roleName});
      if (roleId===undefined && roleIdentifier.safeParse(r.RoleId).success) roleId=r.RoleId;
      check(roleId!==undefined && r.RoleName===roleName && r.RoleId===roleId &&
        typeof r.Path==="string" && r.Path.length<=512 && /^\/(?:[!-~]+\/)?$/.test(r.Path) &&
        r.Arn===`arn:aws:iam::${io.accountId}:role${r.Path}${roleName}` &&
        seconds(r.CreateDate)<=approved.at);
      return decode(trust,r.AssumeRolePolicyDocument);
    };
    const before = await readRole();
    let currentPermissions;
    if (mode!=="trust_only") {
      const p = await io.aws("iam","get-role-policy",{RoleName:roleName,PolicyName:inlinePolicy});
      check(p.PolicyName===inlinePolicy && p.RoleName===roleName);
      const after = await readRole();
      check(JSON.stringify(canonical(before))===JSON.stringify(canonical(after)));
      currentPermissions = decode(permissions,p.PolicyDocument);
    }
    const labels = new Map();
    function label(value) {
      const key = JSON.stringify(canonical(value));
      if (!labels.has(key)) labels.set(key,"ref"+(labels.size+1));
      return labels.get(key);
    }
    function axis(doc,policy,coverage) {
      return {coverage,rows:doc.Statement.map(s=>({
        policy,clause:label(s.Sid),effect:s.Effect.toLowerCase(),
        actions:label(s.Action),scope:label(s.Resource??s.Principal),
        condition:s.Condition?label(s.Condition):null,
      }))};
    }
    function revision({id,at,permissions,trust}) {
      return {id,at,permissions:mode==="trust_only" ? {coverage:"unavailable",rows:[]}
        : {...axis(permissions,"inline","partial"),completePolicy:"inline"},trust:axis(trust,"trust","complete")};
    }
    return {scopeAlias,roleAlias,currentRevision:"current",revisions:[revision(approved),
      revision({id:"current",at:io.now,permissions:currentPermissions,trust:before})]};
  },
};

export const collectors = {
  "aws-rds/db_cost_optimizer":cost,
  "aws-rds/db_instance_health":storage,
  "aws-security/secrets_rotation_compliance":rotation,
  "aws-iam/role_permission_blast_radius":roleReview,
};
