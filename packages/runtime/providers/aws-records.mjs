import { z } from "zod";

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

const db = z.strictObject({
  id: alias, name: z.string().regex(/^[a-z][a-z0-9-]{0,62}$/),
  resourceId: z.string().regex(/^db-[A-Z0-9]{1,60}$/),
  stableSince: time,
});
const selected = (schema, limit) => z.array(schema).min(1).max(limit)
  .refine(rows => ["id","name","resourceId"].every(k => distinct(rows,k)));

async function instance(io, row, start) {
  check(row.stableSince <= start);
  const result = await io.aws("rds","describe-db-instances",{DBInstanceIdentifier:row.name});
  check(result.Marker === undefined && Array.isArray(result.DBInstances) && result.DBInstances.length === 1);
  const r = result.DBInstances[0];
  check(r.DBInstanceIdentifier === row.name && r.DbiResourceId === row.resourceId &&
    r.DBInstanceArn === `arn:aws:rds:${io.region}:${io.accountId}:db:${row.name}` &&
    seconds(r.InstanceCreateTime) <= start && !r.DBClusterIdentifier &&
    ["mysql","mariadb","postgres"].includes(r.Engine));
  return r;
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
  config:z.strictObject({account:alias, databases:selected(db, 15), asOf:time.multipleOf(60)}),
  scope:({asOf}) => ({asOf}),
  async collect({account, databases, asOf}, io) {
    const start = asOf-120;
    check(start >= io.now-14*day && asOf+60 <= io.now);
    const readings = [];
    for (const row of databases) {
      const r = await instance(io,row,start);
      check(Number.isInteger(r.AllocatedStorage) && r.AllocatedStorage > 0 &&
        !r.PendingModifiedValues?.AllocatedStorage && !r.AdditionalStorageVolumes?.length);
      const data = await points(io,row.name,"FreeStorageSpace",start,asOf+60,60);
      for (const {at,value} of data) readings.push({
        volume:row.id, at, capacityMiB:r.AllocatedStorage*1024, freeMiB:Math.floor(value/1048576),
      });
    }
    return {account,coverage:"complete",intervalSeconds:60,volumes:databases.map(d=>d.id),readings};
  },
};

const cost = {
  config:z.strictObject({
    account:alias, start:time.multipleOf(day), acceptCostExplorerCharges:z.literal(true),
    exclusiveAllocationTag:z.string().regex(/^[A-Za-z][A-Za-z0-9_-]{0,63}$/),
    databases:selected(db.extend({tagValue:alias}),10).refine(rows=>distinct(rows,"tagValue")),
  }),
  scope:({start}) => ({start,end:start+day}),
  async collect({account,start,databases,exclusiveAllocationTag},io) {
    const end = start+day;
    check(end <= io.now && start >= io.now-62*day);
    const TimePeriod = {Start:iso(start).slice(0,10),End:iso(end).slice(0,10)};
    const instances = [], charges = [], cpu = [];
    let billing = "complete", usage = "complete";
    for (const row of databases) {
      const r = await instance(io,row,start);
      const family = /^db\.([a-z][a-z0-9]*)\.[a-z0-9]+$/.exec(r.DBInstanceClass)?.[1];
      check(family && typeof r.StorageType === "string");
      instances.push({id:row.id,storage:r.StorageType,family});
      const data = await points(io,row.name,"CPUUtilization",start,end,3600);
      if (data.length === 24 && data.every(p=>p.samples === 60))
        cpu.push({id:row.id,meanBps:Math.round(data.reduce((s,p)=>s+p.value,0)*100/24)});
      else usage = "partial";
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
      if (period.Estimated) billing = "partial";
      const [whole, fraction=""] = amount.Amount.split(".");
      if (!/[1-9]/.test(amount.Amount)) continue;
      const mills = Number(fraction.padEnd(3,"0").slice(0,3));
      charges.push({id:row.id,members:[row.id],minor:Number(whole)*100+Math.round(mills/10)});
    }
    return {account,start,end,currency:"USD",inventory:"complete",billing,usage,instances,charges,cpu};
  },
};

const sameStart = rows => new Set(rows.map(r=>r.startsAt)).size === 1;
const rotation = {
  config:z.strictObject({
    account:alias, singleRotationPerCycle:z.literal(true),
    secrets:z.array(z.strictObject({
      item:alias,cycle:alias,startsAt:time,dueAt:time,
      arn:z.string().regex(/^arn:aws:secretsmanager:[a-z0-9-]+:\d{12}:secret:[A-Za-z0-9/_+=.@-]{1,512}-[A-Za-z0-9]{6}$/),
    }).refine(s=>s.startsAt<=s.dueAt)).min(1).max(30).refine(a=>distinct(a,"item")&&distinct(a,"arn")&&sameStart(a)),
  }),
  scope:(_,now)=>({asOf:now}),
  async collect({account,secrets},io) {
    const records = [], cycles = [];
    let coverage = "complete";
    for (const {arn,...cycle} of secrets) {
      check(arn.startsWith(`arn:aws:secretsmanager:${io.region}:${io.accountId}:secret:`) && cycle.startsAt <= io.now);
      const r = await io.aws("secretsmanager","describe-secret",{SecretId:arn});
      check(r.ARN === arn && !r.DeletedDate && seconds(r.CreatedDate) <= cycle.startsAt);
      cycles.push(cycle);
      if (r.RotationEnabled !== true || r.LastRotatedDate == null) {
        coverage = "partial";
        continue;
      }
      const completedAt = Math.floor(seconds(r.LastRotatedDate));
      check(completedAt <= io.now && completedAt >= Math.floor(seconds(r.CreatedDate)));
      if (completedAt >= cycle.startsAt)
        records.push({id:cycle.item,item:cycle.item,cycle:cycle.cycle,completedAt});
    }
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
const roleReview = {
  config:z.strictObject({
    scopeAlias:alias,roleAlias:alias,roleName:z.string().regex(/^[\w+=,.@-]{1,64}$/),
    roleId:z.string().regex(/^AROA[A-Z0-9]{12,64}$/),
    inlinePolicy:z.string().regex(/^[\w+=,.@-]{1,128}$/),
    approved:z.strictObject({id:alias.refine(s=>s!=="current"),at:time,permissions,trust}),
  }),
  scope:({roleAlias,approved})=>({roleAlias,approvedRevision:approved.id}),
  async collect({scopeAlias,roleAlias,roleName,roleId,inlinePolicy,approved},io) {
    check(approved.at<=io.now);
    const readRole = async () => {
      const {Role:r} = await io.aws("iam","get-role",{RoleName:roleName});
      check(r.RoleName===roleName && r.RoleId===roleId &&
        r.Arn.startsWith(`arn:aws:iam::${io.accountId}:role/`) && r.Arn.endsWith("/"+roleName) &&
        seconds(r.CreateDate)<=approved.at);
      return decode(trust,r.AssumeRolePolicyDocument);
    };
    const before = await readRole();
    const p = await io.aws("iam","get-role-policy",{RoleName:roleName,PolicyName:inlinePolicy});
    check(p.PolicyName===inlinePolicy && p.RoleName===roleName);
    const after = await readRole();
    check(JSON.stringify(canonical(before))===JSON.stringify(canonical(after)));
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
      return {id,at,permissions:axis(permissions,"inline","partial"),trust:axis(trust,"trust","complete")};
    }
    return {scopeAlias,roleAlias,currentRevision:"current",revisions:[revision(approved),
      revision({id:"current",at:io.now,permissions:decode(permissions,p.PolicyDocument),trust:after})]};
  },
};

export const collectors = {
  "aws-rds/db_cost_optimizer":cost,
  "aws-rds/db_instance_health":storage,
  "aws-security/secrets_rotation_compliance":rotation,
  "aws-iam/role_permission_blast_radius":roleReview,
};
