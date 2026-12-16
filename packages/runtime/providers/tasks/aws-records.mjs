import { z } from "zod";

const obj = z.strictObject;
const alias = z.string().regex(/^[A-Za-z][A-Za-z0-9_-]{0,23}$/);
const epoch = z.int().min(0).max(4102444799);
const count = z.int().min(0).max(1e12);
const positive = count.min(1);
const unique = (rows, key) => new Set(rows.map(key)).size === rows.length;
const list = (schema, limit, min = 0, keys = ["id"]) => z.array(schema).min(min).max(limit)
  .refine(rows => keys.every(k => unique(rows, r => r[k])));
const byId = (a,b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
const ids = rows => rows.map(r => r.id).sort();
const functionName = z.string().regex(/^[A-Za-z0-9_-]{1,64}$/);
const version = z.string().regex(/^[1-9][0-9]{0,15}$/);
const awsId = z.string().regex(/^[A-Za-z0-9_-]{1,128}$/);
const scope = { accountId:z.string().regex(/^\d{12}$/), region:z.string().regex(/^[a-z]{2}-[a-z]+-\d$/) };
function check(ok) {
  if (!ok) throw new Error("Inconsistent or incomplete AWS evidence");
}
function checkScope(row,io) {
  check(row.accountId === io.accountId && row.region === io.region);
}
function timestamp(s) {
  check(z.iso.datetime({offset:true}).safeParse(s).success && Number.isFinite(Date.parse(s)));
  return Date.parse(s);
}

// Date.parse truncates to milliseconds. Against a whole-second boundary,
// only a nonzero remainder can turn a millisecond tie into a later update.
const subMillisecond = z.literal(true).optional();
function reviewTime(value) {
  const ms = timestamp(value);
  return {ms,...(/\.\d{3}\d*[1-9]/.test(value) ? {subMillisecond:true} : {})};
}
function compareSecond(ms,remainder,second) {
  return Math.sign(ms-second*1000) || (remainder ? 1 : 0);
}

// Count balances are independent of Lambda's invocation metrics.
const window = obj({
  partition:alias, unit:alias, start:epoch, end:epoch, complete:z.boolean(),
  opening:count, admitted:count, completed:count, otherTerminal:count, closing:count,
}).refine(w => w.start < w.end);
const pair = obj({ id:alias, before:window, after:window });
const workLog = obj({
  start:epoch,end:epoch,complete:z.boolean(),opening:count,closing:count,
  events:z.array(obj({ job:alias,at:epoch,kind:z.enum(["admitted","completed","otherTerminal"]) })).max(500),
});
const loggedPair = obj({id:alias,partition:alias,unit:alias,before:workLog,after:workLog});
function countWork({id,partition,unit,before,after}) {
  const duplicates = [];
  function summarize({events,...interval},priorJobs) {
    const totals = {admitted:0,completed:0,otherTerminal:0};
    const jobs = new Map();
    for (const {job,at,kind} of events) {
      check(at >= interval.start && at < interval.end);
      const seen = jobs.get(job) ?? {};
      const transition = kind === "admitted" ? "arrival" : "terminal";
      check(seen[transition] === undefined);
      seen[transition] = at;
      check(seen.arrival === undefined || seen.terminal === undefined || seen.arrival <= seen.terminal);
      if (transition === "arrival") {
        // Any prior event means this execution was already admitted or ended.
        check(!priorJobs?.has(job));
      } else if (priorJobs?.get(job)?.terminal !== undefined) duplicates.push(job);
      jobs.set(job,seen);
      totals[kind]++;
    }
    return {counts:window.parse({...interval,partition,unit,...totals}),jobs};
  }
  const {counts:first,jobs} = summarize(before);
  const {counts:second,jobs:later} = summarize(after,before.end === after.start ? jobs : undefined);
  let carry=null;
  if (before.complete && after.complete && before.end===after.start && !duplicates.length) {
    // Jobs admitted before and still live must cross. A later terminal without
    // a new admission also requires a slot. A matched pair uses just one.
    const live=new Set([...jobs].filter(([,e])=>e.terminal===undefined).map(([job])=>job));
    const inherited=[...later].filter(([,e])=>e.arrival===undefined).map(([job])=>job);
    const matched=inherited.filter(job=>live.has(job)).length;
    const minimum=live.size+inherited.length-matched;
    carry={liveAdmissions:live.size,inheritedTerminals:inherited.length,matched,minimum,
      missingClosing:Math.max(0,minimum-before.closing),missingOpening:Math.max(0,minimum-after.opening)};
  }
  return {id,before:first,after:second,duplicates:duplicates.sort(),carry};
}
const residual = w => w.complete ? w.opening + w.admitted - w.completed - w.otherTerminal - w.closing : null;
// Only application ledger metrics have these semantics. Require one explicit
// sample for every field, including zeroes. An extra publication is ambiguous.
const ledgerFields = ["opening","admitted","completed","otherTerminal","closing"];
const metricName = z.string().regex(/^[A-Za-z0-9_./-]{1,255}$/);
const ledgerMetrics = obj({
  id:alias,partition:alias,unit:alias,complete:z.boolean(),
  end:z.union([epoch,z.literal("now")]),period:positive.max(3600).multipleOf(60),
  namespace:metricName.refine(s => !s.startsWith("AWS/")),
  dimensions:list(obj({Name:metricName,Value:z.string().regex(/^[!-~]{1,256}$/)}),10,1,["Name"]),
  metrics:obj(Object.fromEntries(ledgerFields.map(k => [k,metricName])))
    .refine(m => new Set(Object.values(m)).size === ledgerFields.length),
});
async function readLedger({id,partition,unit,complete,end,period,namespace,dimensions,metrics},io) {
  if (end === "now") end = io.now - io.now % period;
  const start = end - 2*period;
  check(end % period === 0 && end <= io.now && start >= Math.max(0,io.now - 14*86400));
  const iso = at => new Date(at*1000).toISOString();
  const queries = ledgerFields.flatMap(key => ["Sum","SampleCount"].map(Stat => ({
    Id:key+"_"+Stat,
    MetricStat:{Metric:{Namespace:namespace,MetricName:metrics[key],Dimensions:dimensions},Period:period,Stat,Unit:"Count"},
  })));
  const page = await io.aws("cloudwatch","get-metric-data",{
    StartTime:iso(start),EndTime:iso(end),MetricDataQueries:queries,
  });
  // Twenty data points fit one page. Refuse a continuation or warning.
  const clean = row => row.Messages === undefined || (Array.isArray(row.Messages) && !row.Messages.length);
  const results = page.MetricDataResults;
  check(page.NextToken === undefined && clean(page) && Array.isArray(results) &&
    results.length === queries.length && unique(results,r => r.Id));
  const periods = [start,start+period].map(at => ({start:at,end:at+period,partition,unit,complete}));
  for (const {Id} of queries) {
    const result = results.find(r => r.Id === Id);
    check(result?.StatusCode === "Complete" && clean(result));
    const times = z.array(z.string()).length(2).parse(result.Timestamps).map(value => {
      check(!/\.\d*[1-9]/.test(value));
      return timestamp(value);
    });
    const values = z.array(count).length(2).parse(result.Values);
    const [key,stat] = Id.split("_");
    for (const w of periods) {
      const index = times.indexOf(w.start*1000);
      check(index >= 0);
      if (stat === "SampleCount") check(values[index] === 1);
      else w[key] = values[index];
    }
  }
  return pair.parse({id,before:periods[0],after:periods[1]});
}
const balances = {
  name:"aws_lambda_work_boundary_review", kind:"local", evidenceFields:["sources"],
  description:"Do consecutive work ledgers reconcile internally and at the boundary? Differences do not establish loss.",
  kinds:["local","direct"],kindFor:o => o.readLedger ? "direct" : "local",
  config:z.union([obj({ scope:alias, sources:list(z.union([pair,loggedPair]),20,1) }),
    obj({scope:alias,readLedger:ledgerMetrics})]),
  answer:obj({ scope:alias, rows:z.array(pair.extend({
    beforeResidual:z.int().nullable(), afterResidual:z.int().nullable(),
    boundaryDifference:z.int().nullable(),
    combinedResidual:z.int().min(-5e12).max(3e12).nullable().optional(),offsettingDifferences:z.boolean().nullable().optional(),
    carry:obj({liveAdmissions:count.max(500),inheritedTerminals:count.max(500),matched:count.max(500),
      minimum:count.max(1000),missingClosing:count.max(1000),missingOpening:count.max(1000)}).nullable().optional(),
    identityCheck:z.enum(["checked","partial","totals_only","non_contiguous"]),
    duplicateTerminalCount:count.max(500).nullable(),duplicateTerminalExamples:z.array(alias).max(4),
    gaps:z.array(z.enum(["partition","unit","gap","overlap","reversed","incomplete"])),
  })).max(20) }),
  async collect({scope,sources,readLedger:ledger},io) {
    if (ledger) sources = [await readLedger(ledger,io)];
    const rows = sources.map(source => {
      const {id,before,after,duplicates,carry=null} = source.partition ? countWork(source) : source;
      check(before.end <= io.now && after.end <= io.now);
      const gaps = ["partition","unit"].filter(k => before[k] !== after[k]);
      if (after.end <= before.start) gaps.push("reversed");
      else if (before.end !== after.start) gaps.push(before.end < after.start ? "gap" : "overlap");
      if (!before.complete || !after.complete) gaps.push("incomplete");
      const matches = before.end === after.start ? duplicates : undefined;
      const identityCheck = !duplicates ? "totals_only" : !matches ? "non_contiguous"
        : gaps.length ? "partial" : "checked";
      const beforeResidual=residual(before),afterResidual=residual(after);
      const boundaryDifference=gaps.length ? null : before.closing-after.opening;
      const parts=[beforeResidual,boundaryDifference,afterResidual];
      return { id,before,after,gaps,identityCheck,carry,
        duplicateTerminalCount:matches?.length ?? null,duplicateTerminalExamples:matches?.slice(0,4) ?? [],
        beforeResidual,afterResidual,boundaryDifference,
        combinedResidual:gaps.length ? null : beforeResidual+boundaryDifference+afterResidual,
        offsettingDifferences:gaps.length ? null : Math.min(...parts)<0 && Math.max(...parts)>0 };
    }).sort(byId);
    return {scope,rows};
  },
};

const deployment = obj({...scope,functionName,version,completedAt:epoch});
const allocationOptions = {id:alias,functionName,version,graceSeconds:count.max(86400)};
const allocationPoint = obj({requested:positive,allocated:count});
const allocationStatus = z.enum(["IN_PROGRESS","READY","FAILED"]);
const provisioned = {
  name:"aws_lambda_allocation_followup", kind:"hybrid", evidenceFields:["deployment"],
  description:"Has this version reached requested provisioned concurrency after the deployment grace period? Two samples only.",
  config:z.union([
    obj({...allocationOptions,deployment:deployment.extend({...allocationPoint.shape,sampledAt:epoch})}),
    obj({...allocationOptions,deployment,trackAllocation:z.literal(true)}),
  ]),
  historyKey:o => o.trackAllocation ? {id:o.id,functionName:o.functionName,version:o.version,completedAt:o.deployment.completedAt} : null,
  answer:obj({ id:alias, version, requested:positive, completedAt:epoch, deadline:epoch,
    sampledAt:epoch, priorAllocated:count, observedAt:epoch, allocated:count, deficit:count,
    status:allocationStatus,previousRequested:positive.optional(),
    followup:obj({priorDeficit:count,allocationChange:z.int().min(-1e12).max(1e12),sampleSeconds:epoch.min(1),
      deficitAtDeadline:count.nullable(),postGraceDeficits:z.int().min(0).max(2),
      pace:z.enum(["meets","short"]).nullable()}).nullable().optional(),
    state:z.enum(["ready","failed","pending","within_grace","persistent_deficit","new_deficit","above_request","request_changed"]),
  }),
  async collect({id,functionName,version,graceSeconds,deployment:d,trackAllocation},io) {
    checkScope(d,io);
    check(d.functionName === functionName && d.version === version);
    check(d.completedAt <= io.now);
    if (trackAllocation) {
      check(io.history);
      const prior = io.history.previous;
      if (prior) d = {...d,...allocationPoint.parse(prior.value),sampledAt:epoch.parse(prior.at)};
    }
    if (d.sampledAt !== undefined) check(d.completedAt <= d.sampledAt && d.sampledAt < io.now);
    const r = await io.aws("lambda","get-provisioned-concurrency-config",{
      FunctionName:functionName, Qualifier:version,
    });
    const requested = positive.parse(r.RequestedProvisionedConcurrentExecutions);
    const allocated = count.parse(r.AllocatedProvisionedConcurrentExecutions);
    const status = allocationStatus.parse(r.Status);
    const deadline = epoch.parse(d.completedAt + graceSeconds);
    if (!trackAllocation) check(requested === d.requested);
    if (trackAllocation) {
      io.history.save({requested,allocated});
      if (d.sampledAt === undefined) return io.history.bootstrap();
    }
    const deficit = Math.max(0,requested - allocated);
    const observation = {id,version,requested,completedAt:d.completedAt,deadline,
      sampledAt:d.sampledAt,priorAllocated:d.allocated,observedAt:io.now,allocated,deficit,status};
    if (requested !== d.requested) {
      return {...observation,previousRequested:d.requested,state:"request_changed",followup:null};
    }
    const state = status === "FAILED" ? "failed"
      : allocated > d.requested ? "above_request"
      : !deficit ? (status === "READY" ? "ready" : "pending")
      : io.now < deadline ? "within_grace"
      : d.allocated < d.requested ? "persistent_deficit" : "new_deficit";
    const priorDeficit=Math.max(0,requested-d.allocated);
    const allocationChange=allocated-d.allocated;
    const sampleSeconds=io.now-d.sampledAt;
    // Two-point scenario only. Compare products exactly even at the count cap.
    let pace=null;
    if (status==="IN_PROGRESS" && deficit>0 && io.now<deadline) {
      pace=BigInt(allocationChange)*BigInt(deadline-io.now)>=BigInt(deficit)*BigInt(sampleSeconds) ? "meets" : "short";
    }
    const followup={priorDeficit,allocationChange,sampleSeconds,pace,
      deficitAtDeadline:io.now===deadline ? deficit : d.sampledAt===deadline ? priorDeficit : null,
      postGraceDeficits:Number(d.sampledAt>=deadline && priorDeficit>0)+Number(io.now>=deadline && deficit>0)};
    return {...observation,state,followup};
  },
};

// Review declarations only for the selected resource. Never invoke a URL.
const statement = obj({
  id:alias, effect:z.enum(["Allow","Deny"]), action:z.enum(["url","function","both"]),
  applicability:z.enum(["broad","restricted","unknown"]),
});
const declaredPolicy = obj({ id:alias, name:functionName, complete:z.boolean(), statements:list(statement,16) });
const refs = z.array(alias).max(16);
const policyStatement = obj({
  Sid:z.string().optional(),Effect:statement.shape.effect,Principal:z.json(),Resource:z.string(),
  Action:z.union([z.string().min(1),z.array(z.string().min(1)).min(1).max(16)]),Condition:z.json().optional(),
});
const policyDocument = obj({
  Version:z.literal("2012-10-17"),Id:z.string().optional(),Statement:z.array(policyStatement).min(1).max(16),
});
const wildcard = z.union([z.literal("*"),obj({AWS:z.literal("*")})]);
const urlCondition = obj({StringEquals:obj({"lambda:FunctionUrlAuthType":z.literal("NONE")})});
const functionCondition = obj({Bool:obj({"lambda:InvokedViaFunctionUrl":z.union([z.literal("true"),z.literal(true)])})});
const lambdaArn = (io,name) => "arn:aws:lambda:"+io.region+":"+io.accountId+":function:"+name;
async function readDeclarations({name,id},io) {
  const r = await io.aws("lambda","get-policy",{FunctionName:name});
  const doc = policyDocument.parse(JSON.parse(z.string().max(65536).parse(r.Policy)));
  const statements = doc.Statement.map((s,index) => {
    check(s.Resource === lambdaArn(io,name));
    const actions = [s.Action].flat().map(a => a.toLowerCase());
    const url = actions.includes("lambda:invokefunctionurl");
    const fn = actions.includes("lambda:invokefunction");
    const action = url && fn ? "both" : url ? "url" : "function";
    const known = actions.every(a => ["lambda:invokefunctionurl","lambda:invokefunction"].includes(a));
    const condition = s.Condition === undefined ||
      (action === "url" && urlCondition.safeParse(s.Condition).success) ||
      (action === "function" && functionCondition.safeParse(s.Condition).success);
    const broad = known && condition && wildcard.safeParse(s.Principal).success;
    return {id:"s"+(index+1),effect:s.Effect,action,applicability:broad ? "broad" : "unknown"};
  });
  return {id,name,complete:true,statements};
}
const policyAgeLimit = count.max(86400);
const policyStates = ["incomplete","deny_present","pair","url_only","function_only","absent"];
// Export times use whole seconds. A fractional configuration timestamp
// therefore constrains the earliest usable export to the *next* second.
const functionIds = z.array(alias).max(8);
const captureWindow = obj({
  earliestKnownAt:epoch.nullable(), limitingConfigurations:functionIds,
  ageRemainingSeconds:count, refresh:functionIds, incomplete:functionIds,
  unknownTime:functionIds, afterObservation:functionIds, tiedAtCapture:functionIds,
});
function compareCaptureTimes(rows,policyAt,observedAt,age) {
  const known = rows.filter(r => r.configurationModifiedAtMs !== null);
  const ageFloor = Math.max(0,observedAt-age);
  const firstSecond = r => Math.ceil((r.configurationModifiedAtMs + (r.subMillisecond ? 1 : 0))/1000);
  const earliest = Math.max(ageFloor,...known.map(firstSecond));
  return {
    earliestKnownAt:earliest > observedAt ? null : earliest,
    limitingConfigurations:ids(known.filter(r => firstSecond(r) === earliest)),
    ageRemainingSeconds:Math.max(0,policyAt+age-observedAt),
    refresh:ids(rows.filter(r => r.freshnessGaps.length)),
    incomplete:ids(rows.filter(r => !r.complete)),
    unknownTime:ids(rows.filter(r => r.configurationModifiedAtMs === null)),
    afterObservation:ids(known.filter(r => firstSecond(r) > observedAt)),
    tiedAtCapture:ids(known.filter(r => compareSecond(r.configurationModifiedAtMs,r.subMillisecond,policyAt) === 0)),
  };
}
const declarations = {
  name:"aws_lambda_url_declaration_review", kind:"hybrid", evidenceFields:["policies"],
  kinds:["hybrid","direct"],kindFor:o => o.readPolicies ? "direct" : "hybrid",
  description:"Which selected function URL auth modes and documented statements merit policy review? No effective access check.",
  config:z.union([obj({
    functions:z.array(functionName).min(1).max(8).refine(names => new Set(names).size === names.length),
    maxPolicyAgeSeconds:policyAgeLimit.optional(),
    policies:obj({...scope,at:epoch,functions:list(declaredPolicy,8,1,["id","name"])}),
  }),obj({readPolicies:z.literal(true),functions:list(obj({id:alias,name:functionName}),4,1,["id","name"])})]),
  answer:obj({ policyAt:epoch, observedAt:epoch, maxPolicyAgeSeconds:policyAgeLimit, rows:z.array(obj({
    id:alias,auth:z.enum(["AWS_IAM","NONE"]),complete:z.boolean(),urlAllows:refs,functionAllows:refs,
    denies:refs,unknown:refs,restricted:refs,
    policyState:z.enum(policyStates),configurationModifiedAtMs:z.int().nullable(),subMillisecond,
    freshnessGaps:z.array(z.enum(["stale_policy","configuration_changed"])).max(2),
    state:z.enum(["iam_auth","inconclusive",...policyStates]),
  })).max(8),captureWindow:captureWindow.optional() }),
  async collect({functions,policies:p,readPolicies,maxPolicyAgeSeconds=300},io) {
    const policyAt = readPolicies ? io.now : p.at;
    if (!readPolicies) {
      checkScope(p,io);
      check(functions.length === p.functions.length && p.functions.every(f => functions.includes(f.name)));
      check(p.at <= io.now);
    }
    const rows = [];
    for (const selected of readPolicies ? functions : p.functions) {
      const f = readPolicies ? await readDeclarations(selected,io) : selected;
      const r = await io.aws("lambda","get-function-url-config",{FunctionName:f.name});
      check(r.FunctionArn === lambdaArn(io,f.name));
      const broad = f.statements.filter(s => s.applicability === "broad");
      const allows = action => ids(broad.filter(s => s.effect === "Allow" && [action,"both"].includes(s.action)));
      const urlAllows = allows("url"), functionAllows = allows("function");
      const denies = ids(broad.filter(s => s.effect === "Deny"));
      const unknown = ids(f.statements.filter(s => s.applicability === "unknown"));
      const restricted = ids(f.statements.filter(s => s.applicability === "restricted"));
      const policyState = !f.complete || unknown.length ? "incomplete" : denies.length ? "deny_present"
        : urlAllows.length ? (functionAllows.length ? "pair" : "url_only")
        : functionAllows.length ? "function_only" : "absent";
      // Lambda also returns basic UTC offsets such as +0000.
      const {ms:configurationModifiedAtMs,...precision} = r.LastModifiedTime === undefined ? {ms:null}
        : reviewTime(z.string().parse(r.LastModifiedTime).replace(/([+-]\d{2})(\d{2})$/, "$1:$2"));
      const freshnessGaps = [];
      if (io.now - policyAt > maxPolicyAgeSeconds) freshnessGaps.push("stale_policy");
      if (configurationModifiedAtMs !== null && compareSecond(configurationModifiedAtMs,precision.subMillisecond,policyAt) > 0) {
        freshnessGaps.push("configuration_changed");
      }
      const state = r.AuthType === "AWS_IAM" ? "iam_auth" : freshnessGaps.length ? "inconclusive" : policyState;
      rows.push({id:f.id,auth:r.AuthType,complete:f.complete,urlAllows,functionAllows,denies,unknown,restricted,
        policyState,configurationModifiedAtMs,...precision,freshnessGaps,state});
    }
    return {policyAt,observedAt:io.now,maxPolicyAgeSeconds,rows:rows.sort(byId),
      captureWindow:compareCaptureTimes(rows,policyAt,io.now,maxPolicyAgeSeconds)};
  },
};

const dbName = z.string().regex(/^[a-z](?!.*--)[a-z0-9-]{0,62}(?<!-)$/);
const category = z.string().regex(/^[a-z][a-z0-9 -]{0,47}$/);
const event = obj({ id:alias, atMs:z.int().nonnegative(),category });
const ledger = obj({...scope, name:dbName,start:epoch,end:epoch,complete:z.boolean(), events:z.array(event).max(500)});
const eventBridge = z.object({
  id:z.guid(),source:z.literal("aws.rds"),"detail-type":z.literal("RDS DB Instance Event"),
  account:scope.accountId,region:scope.region,resources:z.array(z.string()).length(1),
  detail:z.object({Date:z.string(),SourceType:z.literal("DB_INSTANCE"),SourceIdentifier:dbName,
    SourceArn:z.string(),EventCategories:z.array(category).max(20)}),
});
const exportedEvents = ledger.omit({events:true}).extend({eventBridge:z.array(eventBridge).max(500)});
const dbArn = (io,name) => "arn:aws:rds:"+io.region+":"+io.accountId+":db:"+name;
const eventCategory = c => c.length === 1 ? c[0] : c.length ? "multiple" : "uncategorized";
function projectEvents(rows,io,name) {
  const arn = dbArn(io,name);
  return rows.map(({id,account,region,resources,detail}) => {
    check(account === io.accountId && region === io.region && resources[0] === arn);
    check(detail.SourceIdentifier === name && detail.SourceArn === arn);
    return {id,atMs:timestamp(detail.Date),category:eventCategory(detail.EventCategories)};
  });
}
const page = z.object({
  Marker:z.string().min(1).max(2048).optional(),NextToken:z.never().optional(),
  Events:z.array(z.object({
    Date:z.string(),SourceType:z.literal("db-instance"),SourceIdentifier:dbName,SourceArn:z.string(),
    EventCategories:z.array(category).max(20),
  })).max(100),
});
const iso = at => new Date(at * 1000).toISOString();
function frequencies(events) {
  const counts = new Map();
  for (const e of events) {
    const key = e.atMs + "/" + e.category;
    counts.set(key,(counts.get(key) ?? 0) + 1);
  }
  return counts;
}
function reconcile(api,records) {
  const keyed = new Map();
  for (const row of records) {
    const old = keyed.get(row.id);
    check(!old || (old.atMs === row.atMs && old.category === row.category));
    keyed.set(row.id,row);
  }
  const rows = [...keyed.values()];
  const source = frequencies(api), supplied = frequencies(rows);
  const differences = [...new Set([...source.keys(),...supplied.keys()])]
    .filter(k => source.get(k) !== supplied.get(k)).sort().map(k => {
      const [at,category] = k.split("/");
      return {atMs:Number(at),category,apiCount:source.get(k) ?? 0,exportCount:supplied.get(k) ?? 0};
    }).sort((a,b) => a.atMs-b.atMs);
  const aligned = !differences.length;
  const discrepancies = {differenceCount:differences.length,differences:differences.slice(0,80)};
  const excessApiRows = differences.reduce((n,d) => n+Math.max(0,d.apiCount-d.exportCount),0);
  const excessExportKeys = differences.reduce((n,d) => n+Math.max(0,d.exportCount-d.apiCount),0);
  return {aligned,rows,discrepancies,duplicates:records.length - rows.length,excessApiRows,excessExportKeys};
}
const movement = obj({
  deliveries:obj({
    repeatsBefore:count,repeatsAfter:count,directionChanged:z.boolean().nullable(),
    excessApiRows:count,excessExportKeys:count,
  }).nullable(),
  attribution:obj({
    gains:count,losses:count,offset:count,minimumCategories:count,
    firstContributors:z.array(category).max(5),requiredCount:count,firstRequired:z.array(category).max(5),
  }).nullable(),
});
function eventMovement(categories,records,split,totals,match) {
  const {delta} = totals;
  let deliveries = null, attribution = null;
  if (records) {
    const rawBefore = records.events.filter(e => e.atMs < split*1000).length;
    const rawAfter = records.events.length-rawBefore;
    deliveries = {
      repeatsBefore:rawBefore-totals.before,repeatsAfter:rawAfter-totals.after,
      directionChanged:delta === null ? null : Math.sign(rawAfter-rawBefore) !== Math.sign(delta),
      excessApiRows:match.excessApiRows,excessExportKeys:match.excessExportKeys,
    };
  }
  if (delta !== null) {
    const gains = categories.reduce((sum,c) => sum+Math.max(0,c.delta),0);
    const losses = categories.reduce((sum,c) => sum+Math.max(0,-c.delta),0);
    const offset = Math.min(gains,losses);
    // A contributor is necessary precisely when all the others together
    // would fall short of the absolute net movement.
    const ranked = categories.filter(c => c.delta*delta > 0)
      .sort((a,b) => Math.abs(b.delta)-Math.abs(a.delta));
    const required = ranked.filter(c => Math.abs(c.delta)>offset);
    let remaining = Math.abs(delta), minimumCategories = 0;
    while (remaining > 0) remaining -= Math.abs(ranked[minimumCategories++].delta);
    attribution = {gains,losses,offset,minimumCategories,
      firstContributors:ranked.slice(0,Math.min(5,minimumCategories)).map(c => c.category),
      requiredCount:required.length,firstRequired:required.slice(0,5).map(c => c.category)};
  }
  return {deliveries,attribution};
}
const volume = {
  name:"aws_rds_category_change",kind:"hybrid",evidenceFields:["records"],
  kinds:["hybrid","direct"],kindFor:o => o.end === "now" ? "direct" : "hybrid",
  description:"Which categories account for a change in RDS event rows? Distinct counts require a matching keyed export.",
  config:z.union([
    obj({id:alias,name:dbName,end:epoch,seconds:positive.max(6*86400),records:z.union([ledger,exportedEvents]).optional()}),
    obj({id:alias,name:dbName,end:z.literal("now"),seconds:positive.max(6*86400)}),
    obj({id:alias,name:dbName,records:z.union([ledger,exportedEvents])}),
  ]),
  answer:obj({ id:alias,start:epoch,split:epoch,end:epoch, pages:positive,apiRows:count,
    basis:z.enum(["provider_rows","distinct_keys","incomplete_export","export_disagrees"]),
    differenceCount:count.optional(),
    differences:z.array(obj({atMs:z.int().nonnegative(),category,apiCount:count,exportCount:count})).max(80).optional(),
    duplicates:count.nullable(), before:count,after:count,delta:z.int().nullable(),
    categories:z.array(obj({category,before:count,after:count,delta:z.int().nullable()})).max(50),
    movement:movement.optional(),
  }),
  async collect({id,name,end,seconds,records},io) {
    if (end === "now") end = epoch.parse(io.now);
    if (end === undefined) {
      end = records.end;
      seconds = positive.max(6*86400).parse((end-records.start)/2);
    }
    const split = end-seconds, start = split-seconds;
    check(end <= io.now && start >= io.now-13*86400);
    if (records) {
      checkScope(records,io);
      if (records.eventBridge) records = {...records,events:projectEvents(records.eventBridge,io,name)};
      check(records.name === name && records.start === start && records.end === end &&
        records.events.every(e => e.atMs >= start*1000 && e.atMs < end*1000));
    }
    const api = [], markers = new Set();
    let marker, pages = 0;
    do {
      check(++pages <= 10);
      const r = page.parse(await io.aws("rds","describe-events",{
        SourceType:"db-instance",SourceIdentifier:name,StartTime:iso(start),EndTime:iso(end),
        MaxRecords:100,...(marker ? {Marker:marker} : {}),
      }));
      for (const row of r.Events) {
        check(row.SourceIdentifier === name && row.SourceArn === dbArn(io,name));
        const atMs = timestamp(row.Date);
        check(atMs >= start*1000 && atMs <= end*1000);
        if (atMs === end*1000) continue;
        api.push({atMs,category:eventCategory(row.EventCategories)});
      }
      marker = r.Marker;
      check(!markers.has(marker));
      markers.add(marker);
    } while (marker);
    const match = records && reconcile(api,records.events);
    const basis = !records ? "provider_rows" : !records.complete ? "incomplete_export"
      : match.aligned ? "distinct_keys" : "export_disagrees";
    const rows = match?.rows ?? api;
    function changes(events) {
      const before = events.filter(e => e.atMs < split*1000).length;
      const after = events.length - before;
      return {before,after,delta:!records || basis === "distinct_keys" ? after - before : null};
    }
    const categories = [...new Set(rows.map(e => e.category))].sort()
      .map(category => ({category,...changes(rows.filter(e => e.category === category))}))
      .sort((a,b) => (b.delta ?? 0) - (a.delta ?? 0));
    const totals = changes(rows);
    return {id,start,split,end,pages,apiRows:api.length,basis,...match?.discrepancies,duplicates:match?.duplicates ?? null,
      ...totals,categories,movement:eventMovement(categories,records,split,totals,match)};
  },
};

const ref = obj({id:alias,type:z.enum(["finding","group"])});
const token = r => r.type + "/" + r.id;
const investigation = obj({id:alias,complete:z.boolean(),refs:z.array(ref).max(6).refine(rs => unique(rs,token))});
const review = obj({scope:alias,map:alias,at:epoch,complete:z.boolean(),cases:list(investigation,5)});
const contains = (c,r) => c?.refs.some(x => token(x) === token(r));
const caseCover = obj({
  pairs:count.max(10),minimumFiles:count.max(5),choices:positive.max(32),
  example:z.array(alias).max(5),required:z.array(alias).max(5),
});
// At most 32 subsets. One file suffices to start a pair review, even when
// the pair has several shared references. Verification can require both.
function coverPairs(cases,includePossible) {
  const edges = [];
  for (const [i,a] of cases.entries()) {
    for (let j=i+1; j<cases.length; j++) {
      const b = cases[j];
      const shared = a.refs.some(r => contains(b,r));
      const possible = (!a.complete && (!b.complete || b.refs.length)) || (!b.complete && a.refs.length);
      if (shared || (includePossible && possible)) edges.push((1 << i) | (1 << j));
    }
  }
  const covers = [];
  for (let mask=0; mask<2**cases.length; mask++) {
    if (edges.every(edge => mask & edge)) covers.push(ids(cases.filter((_,i) => mask & (1 << i))));
  }
  const minimumFiles = Math.min(...covers.map(c => c.length));
  const best = covers.filter(c => c.length === minimumFiles);
  const example = best[0], required = example.filter(id => best.every(c => c.includes(id)));
  return {pairs:edges.length,minimumFiles,choices:best.length,example,required};
}
// Read existing administrative records by exact ID. Never follow links to
// other OpsItems. A version belongs to a single record, not to the whole set.
const opsItemId = z.string().regex(/^oi-[0-9a-f]{12}$/);
const selectedItem = obj({id:alias,opsItemId});
async function readItem(io,id) {
  const response = await io.aws("ssm","get-ops-item",{OpsItemId:id});
  const item = response.OpsItem;
  check(response.NextToken === undefined && item.OpsItemId === id &&
    item.OpsItemArn === `arn:aws:ssm:${io.region}:${io.accountId}:opsitem/${id}`);
  const created = timestamp(item.CreatedTime), modified = timestamp(item.LastModifiedTime);
  check(created >= 0 && created <= modified && modified <= io.now*1000);
  return item;
}
const caseLinks = obj({
  scope:alias,map:alias,complete:z.boolean(),cases:list(selectedItem.extend({complete:z.boolean()}),5,2,["id","opsItemId"]),
  references:list(ref.extend({opsItemId}),30,1,["opsItemId"]).refine(rs => unique(rs,token)),
}).refine(o => !o.references.some(r => o.cases.some(c => c.opsItemId === r.opsItemId)));
const caseVersions = list(obj({id:alias,version:z.string().regex(/^[1-9][0-9]{0,15}$/)}),5,2);
async function readCases({scope,map,complete,cases,references},io) {
  const rows = [], versions = [];
  for (const {id,opsItemId:itemId,complete:covered} of cases) {
    const item = await readItem(io,itemId);
    const links = list(obj({OpsItemId:opsItemId}),6,0,["OpsItemId"]).parse(item.RelatedOpsItems);
    const refs = links.map(link => {
      const match = references.find(r => r.opsItemId === link.OpsItemId);
      check(match);
      return {id:match.id,type:match.type};
    });
    rows.push({id,complete:covered,refs});
    versions.push({id,version:item.Version});
  }
  return {review:review.parse({scope,map,at:io.now,complete,cases:rows}),versions:caseVersions.parse(versions)};
}
function linkHistory(o) {
  if (!o.rememberReview) return null;
  if (!o.readCaseLinks) return {scope:o.after.scope,map:o.after.map};
  const {scope,map,cases,references} = o.readCaseLinks;
  const byItem = (a,b) => a.opsItemId < b.opsItemId ? -1 : 1;
  return {scope,map,cases:cases.map(({id,opsItemId}) => ({id,opsItemId})).sort(byItem),references:[...references].sort(byItem)};
}
function validateVersions(previous,current) {
  check(previous.versions.length === current.versions.length);
  for (const {id,version} of current.versions) {
    const prior = previous.versions.find(v => v.id === id);
    check(prior && BigInt(prior.version) <= BigInt(version));
    if (prior.version === version) {
      const keys = state => state.review.cases.find(c => c.id === id).refs.map(token).sort().join(",");
      check(keys(previous) === keys(current));
    }
  }
}
const overlap = {
  name:"aws_detective_reference_changes",kind:"local",evidenceFields:["before","after"],
  description:"Which investigation pairs now share typed references, and does prior coverage establish a change?",
  kinds:["local","direct","hybrid"],kindFor:o => !o.readCaseLinks ? "local" : o.before ? "hybrid" : "direct",
  config:z.union([obj({before:review,after:review}),obj({rememberReview:z.literal(true),after:review}),
    obj({readCaseLinks:caseLinks,rememberReview:z.literal(true)}),obj({readCaseLinks:caseLinks,before:review.extend(scope)})]),
  historyKey:linkHistory,
  answer:obj({
    scope:alias,map:alias,beforeAt:epoch,afterAt:epoch,priorComplete:z.boolean(),currentComplete:z.boolean(),
    priorPartial:z.array(alias),currentPartial:z.array(alias),priorOnly:z.array(alias),currentOnly:z.array(alias),
    pairReview:obj({observed:caseCover,includingPossible:caseCover}).optional(),
    lost:z.array(obj({left:alias,right:alias,references:z.array(ref).min(1).max(6),
      state:z.enum(["confirmed_loss","uncertain_absence"])})).max(20),
    shared:z.array(obj({left:alias,right:alias,reference:ref,
      state:z.enum(["repeated","new_overlap","first_seen_history_uncertain"])})).max(60),
  }),
  async collect({before,after,rememberReview,readCaseLinks},io) {
    let captured;
    if (readCaseLinks) {
      if (before) {
        checkScope(before,io);
        check(before.scope === readCaseLinks.scope && before.map === readCaseLinks.map && before.at < io.now);
      }
      captured = await readCases(readCaseLinks,io);
      after = captured.review;
    }
    if (rememberReview) {
      check(io.history && after.at <= io.now);
      const prior = io.history.previous;
      if (!prior) {
        io.history.save(captured ?? after);
        return io.history.bootstrap();
      }
      if (captured) {
        const previous = obj({review,versions:caseVersions}).parse(prior.value);
        validateVersions(previous,captured);
        before = previous.review;
      } else before = review.parse(prior.value);
      check(before.at <= prior.at && prior.at < io.now);
    }
    check(before.scope === after.scope && before.map === after.map && before.at < after.at && after.at <= io.now);
    if (rememberReview) io.history.save(captured ?? after);
    const shared = [], lost = [];
    const cases = [...after.cases].sort(byId);
    for (const [i,a] of cases.entries()) {
      for (const b of cases.slice(i+1)) {
        const oldA = before.cases.find(c => c.id === a.id);
        const oldB = before.cases.find(c => c.id === b.id);
        // Group former overlaps by pair and certainty to keep both directions within the byte limit.
        const losses = new Map();
        for (const r of (oldA?.refs ?? []).filter(r => contains(oldB,r)).sort((x,y) => token(x)<token(y)?-1:1)) {
          if (contains(a,r) && contains(b,r)) continue;
          const confirmed = (a.complete && !contains(a,r)) || (b.complete && !contains(b,r));
          const state = confirmed ? "confirmed_loss" : "uncertain_absence";
          if (!losses.has(state)) losses.set(state,[]);
          losses.get(state).push(r);
        }
        for (const [state,references] of losses) lost.push({left:a.id,right:b.id,references,state});
        for (const r of a.refs.filter(r => contains(b,r)).sort((x,y) => token(x)<token(y)?-1:1)) {
          const state = contains(oldA,r) && contains(oldB,r) ? "repeated"
            : oldA?.complete && oldB?.complete ? "new_overlap" : "first_seen_history_uncertain";
          shared.push({left:a.id,right:b.id,reference:r,state});
        }
      }
    }
    const absent = (a,b) => ids(a.cases.filter(c => !b.cases.some(k => c.id === k.id)));
    return {scope:after.scope,map:after.map,beforeAt:before.at,afterAt:after.at,
      priorComplete:before.complete,currentComplete:after.complete,
      pairReview:{observed:coverPairs(cases,false),includingPossible:coverPairs(cases,true)},
      priorPartial:ids(before.cases.filter(c => !c.complete)),currentPartial:ids(cases.filter(c => !c.complete)),
      priorOnly:absent(before,after),currentOnly:absent(after,before),shared,lost};
  },
};

// No enumeration. Join returned alerts by selected ID and reject unrequested or duplicate records.
const selection = list(obj({id:alias,findingId:awsId}),24,1,["id","findingId"]);
function joinFindings(selected,rows,key) {
  const index = new Map();
  for (const row of rows) {
    const id = row[key];
    check(!index.has(id) && selected.some(s => s.findingId === id));
    index.set(id,row);
  }
  return [...selected].sort(byId).map(s => ({...s,row:index.get(s.findingId)}));
}
const bucketName = z.string().regex(/^[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$/);
const levels = z.enum(["Low","Medium","High"]);
const macieRecord = z.object({
  ...scope,id:awsId,
  severity:z.object({description:levels.optional()}).optional(),
  resourcesAffected:z.object({s3Bucket:z.object({name:bucketName.optional()}).optional()}).optional(),
});
// For each attainable number of additional thresholds, minimize how many
// selected uncertain records would have to qualify. At most 2^8 subsets.
// Restricted records can pay only their own deficit. A shared record pays once.
function thresholdBounds(results,candidates) {
  const shared = candidates.filter(c => c.bucket === null).length;
  const open = results.filter(b => b.state !== "reached").map(b => {
    const need = b.threshold - b.confirmed.length;
    return {need,sharedNeed:Math.max(0,need - candidates.filter(c => c.bucket === b.id).length)};
  });
  const costs = new Map();
  for (let mask = 1; mask < 2 ** open.length; mask++) {
    let additional = 0, records = 0, sharedNeed = 0;
    for (const [i,b] of open.entries()) {
      if (!(mask & (1 << i))) continue;
      additional++;
      records += b.need;
      sharedNeed += b.sharedNeed;
    }
    if (sharedNeed <= shared && records < (costs.get(additional) ?? Infinity))
      costs.set(additional,records);
  }
  const reached = results.length - open.length;
  return {reached,possible:reached + costs.size,
    minimumResolutions:[...costs].sort(([a],[b]) => a-b).map(([additional,records]) => ({additional,records}))};
}
const thresholds = {
  name:"aws_macie_bucket_threshold_review",kind:"direct",
  description:"Which buckets reach the chosen threshold among selected existing alerts, and how many uncertain records would need to qualify for more to reach it?",
  config:obj({ complete:z.boolean(),minimum:levels,selected:selection,
    buckets:list(obj({id:alias,name:bucketName,threshold:positive}),8,1,["id","name"]),
  }),
  answer:obj({ observedAt:epoch,minimum:levels,complete:z.boolean(),notReturned:z.array(alias),
    candidates:z.array(obj({id:alias,bucket:alias.nullable()})).max(24),
    simultaneousMaximum:count.max(8).nullable(),
    selectedThresholds:obj({
      reached:count.max(8),possible:count.max(8),
      minimumResolutions:z.array(obj({additional:positive.max(8),records:positive.max(24)})).max(8),
    }).optional(),
    buckets:z.array(obj({
      id:alias,threshold:positive,confirmed:z.array(alias),maximum:count.nullable(),
      state:z.enum(["reached","below","indeterminate"]),needsList:z.boolean(),
      review:z.array(obj({id:alias,missing:z.array(z.enum(["record","bucket","severity"]))})).max(24),
    })).max(8),
  }),
  async collect({minimum,complete,selected,buckets},io) {
    const r = await io.aws("macie2","get-findings",{findingIds:selected.map(s => s.findingId)});
    const rows = z.array(macieRecord).max(24).parse(r.findings);
    for (const f of rows) checkScope(f,io);
    const alerts = joinFindings(selected,rows,"id");
    const byAlert = new Map();
    const results = buckets.map(({id,name,threshold}) => {
      const confirmed = [], candidates = [];
      for (const {id:alert,row} of alerts) {
        const bucket = row?.resourcesAffected?.s3Bucket?.name;
        const severity = row?.severity?.description;
        if ((bucket && bucket !== name) || (severity && levels.options.indexOf(severity) < levels.options.indexOf(minimum))) continue;
        const missing = [];
        if (!row) missing.push("record");
        else {
          if (!bucket) missing.push("bucket");
          if (!severity) missing.push("severity");
        }
        if (missing.length) {
          candidates.push({id:alert,missing});
          byAlert.set(alert,bucket ? id : null);
        }
        else confirmed.push(alert);
      }
      const maximum = complete ? confirmed.length + candidates.length : null;
      const state = confirmed.length >= threshold ? "reached"
        : maximum !== null && maximum < threshold ? "below" : "indeterminate";
      return {id,threshold,confirmed,maximum,state,needsList:!complete && state === "indeterminate",
        review:state === "indeterminate" ? candidates : []};
    }).sort(byId);
    const candidates = [...byAlert].map(([id,bucket]) => ({id,bucket})).sort(byId);
    const selectedThresholds = thresholdBounds(results,candidates);
    return {observedAt:io.now,minimum,complete,candidates,selectedThresholds,
      simultaneousMaximum:complete ? selectedThresholds.possible : null,
      notReturned:ids(alerts.filter(a => !a.row)),buckets:results};
  },
};

const severity = z.number().min(0).max(10);
const guardFinding = z.object({
  Id:awsId, Arn:z.string(), AccountId:scope.accountId, Region:scope.region, Severity:severity, UpdatedAt:z.string().transform(reviewTime),
});
const reviewOptions = {cutoff:severity,selected:selection,detectorId:awsId};
const guardPoints = list(obj({id:alias,severity}),24);
const reviewRange = obj({minimum:z.int().min(-24).max(24),maximum:z.int().min(-24).max(24)});
const reviewWorkload = obj({
  entering:reviewRange,leaving:reviewRange,net:reviewRange,
  replacementsIfFlat:reviewRange.nullable(),
  uncertainMembership:z.array(alias).max(24),unorderedMoves:z.array(alias).max(24),
});
// Compare the membership of two review lists, independent of update order.
// A missing row can enter OR leave, never both. For each feasible net change
// retain the possible number of entrants (departures follow by subtraction).
function reviewFlow(rows,priorComplete,cutoff) {
  const uncertainMembership = [], unorderedMoves = [];
  let outcomes = new Map([[0,new Set([0])]]);
  for (const r of rows) {
    const prior = r.before !== null ? [Number(r.before >= cutoff)]
      : !r.priorPresent && priorComplete ? [0] : cutoff === 0 && r.priorPresent ? [1] : [0,1];
    const current = r.after === null ? [0,1] : [Number(r.after >= cutoff)];
    if (prior.length > 1 || current.length > 1) uncertainMembership.push(r.id);
    if (["temporal_conflict","temporal_tie"].includes(r.state) && prior[0] !== current[0]) unorderedMoves.push(r.id);
    const changes = new Set(prior.flatMap(a => current.map(b => b-a)));
    const next = new Map();
    for (const [net,entrants] of outcomes) {
      for (const change of changes) {
        const key = net+change;
        if (!next.has(key)) next.set(key,new Set());
        for (const n of entrants) next.get(key).add(n+Math.max(0,change));
      }
    }
    outcomes = next;
  }
  const range = values => ({minimum:Math.min(...values),maximum:Math.max(...values)});
  const entering = [], leaving = [];
  for (const [net,entrants] of outcomes) {
    for (const n of entrants) {
      entering.push(n);
      leaving.push(n-net);
    }
  }
  return {entering:range(entering),leaving:range(leaving),net:range([...outcomes.keys()]),
    replacementsIfFlat:outcomes.has(0) ? range(outcomes.get(0)) : null,uncertainMembership,unorderedMoves};
}
const handoff = {
  name:"aws_guardduty_review_changes",kind:"hybrid",evidenceFields:["previous"],
  kinds:["hybrid","direct"],kindFor:o => o.trackReview ? "direct" : "hybrid",
  description:"Which selected alerts crossed a single severity cutoff since review? Missing details stay unresolved.",
  config:z.union([obj({...reviewOptions,previous:obj({
    ...scope,detectorId:awsId,at:epoch,complete:z.boolean(),
    findings:list(obj({findingId:awsId,severity:severity.nullable()}),50,0,["findingId"]),
  }) }),obj({...reviewOptions,trackReview:z.literal(true)})]),
  historyKey:o => o.trackReview ? {detectorId:o.detectorId,selected:structuredClone(o.selected).sort(byId)} : null,
  answer:obj({ previousAt:epoch,observedAt:epoch,priorComplete:z.boolean(),cutoff:severity,
    reviewWorkload:reviewWorkload.optional(),
    rows:z.array(obj({id:alias,priorPresent:z.boolean(),before:severity.nullable(),after:severity.nullable(),
      updatedAtMs:z.int().nullable(),subMillisecond,updatedSinceReview:z.boolean().nullable(),state:z.enum(["missing_current","unknown_history","new_above","new_below",
        "temporal_conflict","temporal_tie","crossed_up","crossed_down","still_above","still_below"]),
    })).max(24),
  }),
  async collect({cutoff,previous:p,selected,detectorId,trackReview},io) {
    if (trackReview) {
      check(io.history);
      const prior = io.history.previous;
      if (prior) {
        const points = guardPoints.parse(prior.value);
        const findings = points.map(({id,severity}) => {
          const target = selected.find(s => s.id === id);
          check(target);
          return {findingId:target.findingId,severity};
        });
        p = {at:epoch.parse(prior.at),complete:findings.length === selected.length,findings};
      }
    } else {
      checkScope(p,io);
      check(detectorId === p.detectorId);
    }
    if (p) check(p.at < io.now);
    const r = await io.aws("guardduty","get-findings",{
      DetectorId:detectorId,FindingIds:selected.map(s => s.findingId),
    });
    const findings = z.array(guardFinding).max(24).parse(r.Findings);
    const joined = joinFindings(selected,findings,"Id");
    for (const row of findings) {
      checkScope({accountId:row.AccountId,region:row.Region},io);
      check(row.Arn === `arn:aws:guardduty:${io.region}:${io.accountId}:detector/${detectorId}/finding/${row.Id}`);
      check(compareSecond(row.UpdatedAt.ms,row.UpdatedAt.subMillisecond,io.now) <= 0);
    }
    if (trackReview) {
      io.history.save(joined.filter(f => f.row).map(({id,row}) => ({id,severity:row.Severity})));
      if (!p) return io.history.bootstrap();
    }
    const rows = joined.map(({id,findingId,row}) => {
      const old = p.findings.find(e => e.findingId === findingId);
      const before = old?.severity ?? null, after = row?.Severity ?? null;
      const {ms:updatedAtMs,...precision} = row?.UpdatedAt ?? {ms:null};
      const order = row ? compareSecond(updatedAtMs,precision.subMillisecond,p.at) : null;
      const updatedSinceReview = order ? order > 0 : null;
      const state = after === null ? "missing_current"
        : !old && p.complete ? (after >= cutoff ? "new_above" : "new_below")
        : before === null ? "unknown_history"
        : before !== after && order === 0 ? "temporal_tie"
        : before !== after && order < 0 ? "temporal_conflict"
        : after >= cutoff ? (before < cutoff ? "crossed_up" : "still_above")
        : before >= cutoff ? "crossed_down" : "still_below";
      return {id,priorPresent:!!old,before,after,updatedAtMs,...precision,updatedSinceReview,state};
    });
    return {previousAt:p.at,observedAt:io.now,priorComplete:p.complete,cutoff,rows,
      reviewWorkload:reviewFlow(rows,p.complete,cutoff)};
  },
};

const dimensions = {
  status:z.enum(["ACTIVE","SUPPRESSED","CLOSED"]),
  severity:z.enum(["INFORMATIONAL","LOW","MEDIUM","HIGH","CRITICAL","UNTRIAGED"]),
  exploitAvailable:z.enum(["YES","NO"]),
  fixAvailable:z.enum(["YES","NO","PARTIAL"]),
};
const field = z.enum(Object.keys(dimensions));
const fields = build => Object.fromEntries(Object.entries(dimensions).map(([k,v]) => [k,build(v)]));
const filters = obj(fields(v => z.array(v).min(1).max(v.options.length).refine(a => new Set(a).size === a.length)));
const alert = obj({id:alias,openedAt:epoch.optional(),...fields(v => v.nullable())});
const assignment = obj({id:alias,owner:alias.nullable(),dueAt:epoch.nullable()});
const records = {scope:alias,map:alias,at:epoch,complete:z.boolean()};
const updates = obj({...records,changes:z.array(assignment.extend({at:epoch})).max(500)});
function latestAssignments({changes,...roster}) {
  const seen = new Set(), latest = new Map();
  for (const {at,...row} of changes) {
    const key = row.id + "/" + at;
    check(at <= roster.at && !seen.has(key));
    seen.add(key);
    const prior = latest.get(row.id);
    if (!prior || prior.at < at) latest.set(row.id,{at,...row});
  }
  check(latest.size <= 48);
  return {...roster,rows:[...latest.values()]};
}
const assignmentHistory = obj({
  id:alias,snapshots:count,preOpening:count,ownerChanges:count,reassignmentsAfterGap:count,
  extensions:count,extensionsPastDue:count,
  lastPastDueExtension:obj({previousDueAt:epoch,changedAt:epoch,revisedDueAt:epoch}).nullable(),
});
// A null owner breaks the chain. Deadline comparisons need valid dates at
// both adjacent snapshots and a change strictly later than the old deadline.
function assignmentChanges({id,openedAt},changes) {
  const matched = changes.filter(c => c.id === id);
  const ordered = matched.filter(c => openedAt === undefined || c.at >= openedAt)
    .sort((a,b) => a.at-b.at);
  let ownerChanges = 0, reassignmentsAfterGap = 0, seenOwner = false;
  let extensions = 0, extensionsPastDue = 0, lastPastDueExtension = null;
  for (const [i,row] of ordered.entries()) {
    const prior = ordered[i-1];
    if (row.owner !== null) {
      if (seenOwner && prior.owner === null) reassignmentsAfterGap++;
      else if (seenOwner && prior.owner !== row.owner) ownerChanges++;
      seenOwner = true;
    }
    if (!prior || prior.dueAt === null || row.dueAt === null ||
        prior.dueAt < (openedAt ?? 0) || row.dueAt <= prior.dueAt) continue;
    extensions++;
    if (row.at > prior.dueAt) {
      extensionsPastDue++;
      lastPastDueExtension = {previousDueAt:prior.dueAt,changedAt:row.at,revisedDueAt:row.dueAt};
    }
  }
  return {id,snapshots:ordered.length,preOpening:matched.length-ordered.length,
    ownerChanges,reassignmentsAfterGap,extensions,extensionsPastDue,lastPastDueExtension};
}
const ticketAlerts = obj({...records,rows:list(alert,24)});
const dataKey = z.string().regex(/^[A-Za-z][A-Za-z0-9_.-]{0,127}$/);
const ownerLabel = z.string().regex(/^[!-~]{1,128}$/);
const assignmentSource = obj({
  scope:alias,map:alias,items:list(selectedItem,24,1,["id","opsItemId"]),
  maxAlertAgeSeconds:positive.max(86400*30),ownerKey:dataKey,dueKey:dataKey,
  owners:list(obj({id:alias,value:ownerLabel}),48,0,["id","value"]),
}).refine(o => o.ownerKey !== o.dueKey && o.owners.every(r => r.value !== "-"));
const dataValue = z.object({Type:z.enum(["String","SearchableString"]),Value:z.string().min(1).max(128)});
async function readRoster(source,alerts,io) {
  const {scope,map,items,ownerKey,dueKey,owners,maxAlertAgeSeconds} = source;
  checkScope(alerts,io);
  check(scope === alerts.scope && map === alerts.map && alerts.at <= io.now && io.now-alerts.at <= maxAlertAgeSeconds);
  const selected = new Map(alerts.rows.map(a => [a.id,a]));
  check(items.every(i => selected.has(i.id)) && alerts.rows.every(a => (a.openedAt ?? 0) <= alerts.at));
  const rows = [];
  for (const {id,opsItemId} of items) {
    const item = await readItem(io,opsItemId);
    // LastModifiedTime can concern unrelated fields. It is not an assignment time.
    check(timestamp(item.LastModifiedTime) >= (selected.get(id).openedAt ?? 0)*1000);
    const value = key => dataValue.parse(item.OperationalData[key]).Value;
    const ownerValue = value(ownerKey), dueValue = value(dueKey);
    const owner = ownerValue === "-" ? null : owners.find(o => o.value === ownerValue)?.id;
    check(owner !== undefined && (dueValue === "-" || /^(0|[1-9][0-9]{0,9})$/.test(dueValue)));
    const dueAt = dueValue === "-" ? null : epoch.parse(Number(dueValue));
    rows.push({id,owner,dueAt});
  }
  return {scope,map,at:io.now,complete:rows.length === alerts.rows.length,rows};
}
const tickets = {
  name:"aws_inspector_ticket_handoff",kind:"local",evidenceFields:["alerts","roster"],
  description:"Which existing alerts match the team's review filter and need ownership, deadline or data follow-up? No scans or ticket writes.",
  kinds:["local","hybrid"],kindFor:o => o.readAssignments ? "hybrid" : "local",
  config:z.union([obj({filters,alerts:ticketAlerts,
    roster:z.union([obj({...records,rows:list(assignment,48)}),updates])}),
    obj({filters,alerts:ticketAlerts.extend(scope),readAssignments:assignmentSource})]),
  answer:obj({scope:alias,alertsAt:epoch,rosterAt:epoch,asOf:epoch,alertsComplete:z.boolean(),rosterComplete:z.boolean(),
    assignmentHistory:z.array(assignmentHistory).max(24).nullable().optional(),
    filters,unmatchedRoster:z.array(alias),rows:z.array(alert.extend({
      mismatch:z.array(field),missing:z.array(field),owner:alias.nullable(),dueAt:epoch.nullable(),
      assignmentAt:epoch.optional(),assignmentBeforeOpening:z.literal(true).optional(),
      dueBeforeOpening:epoch.optional(),
      state:z.enum(["excluded","missing_data","roster_unknown","unassigned","missing_deadline","overdue","scheduled"]),
    })).max(24),
  }),
  async collect({filters,alerts,roster,readAssignments},io) {
    if (readAssignments) roster = await readRoster(readAssignments,alerts,io);
    check(alerts.scope === roster.scope && alerts.map === roster.map && alerts.at <= io.now && roster.at <= io.now);
    const changes = roster.changes;
    if (changes) roster = latestAssignments(roster);
    const rows = alerts.rows.map(a => {
      check(a.openedAt === undefined || a.openedAt <= alerts.at);
      const missing = field.options.filter(k => a[k] === null);
      const mismatch = field.options.filter(k => a[k] !== null && !filters[k].includes(a[k]));
      const link = roster.rows.find(t => t.id === a.id);
      const chronology = {};
      if (link?.at !== undefined) chronology.assignmentAt = link.at;
      if (link && a.openedAt !== undefined) {
        if ((link.at ?? roster.at) < a.openedAt) chronology.assignmentBeforeOpening = true;
        if (link.dueAt !== null && link.dueAt < a.openedAt) chronology.dueBeforeOpening = link.dueAt;
      }
      const owner = chronology.assignmentBeforeOpening ? null : link?.owner ?? null;
      const conflict = chronology.assignmentBeforeOpening || chronology.dueBeforeOpening !== undefined;
      const dueAt = conflict ? null : link?.dueAt ?? null;
      const state = mismatch.length ? "excluded" : missing.length ? "missing_data"
        : conflict ? "roster_unknown"
        : !link && (!roster.complete || roster.at < (a.openedAt ?? alerts.at)) ? "roster_unknown"
        : owner === null ? "unassigned" : dueAt === null ? "missing_deadline"
        : dueAt < io.now ? "overdue" : "scheduled";
      return {...a,mismatch,missing,owner,dueAt,...chronology,state};
    }).sort(byId);
    return {scope:alerts.scope,alertsAt:alerts.at,rosterAt:roster.at,asOf:io.now,
      alertsComplete:alerts.complete,rosterComplete:roster.complete,filters,rows,
      assignmentHistory:changes ? rows.filter(r => !r.mismatch.length && !r.missing.length)
        .map(r => assignmentChanges(r,changes)) : null,
      unmatchedRoster:ids(roster.rows.filter(t => !rows.some(a => a.id === t.id)))};
  },
};

export const collectors = {
  "aws-lambda/event_source_triage":balances,
  "aws-lambda/function_health_snapshot":provisioned,
  "aws-lambda/function_url_exposure":declarations,
  "aws-rds/db_event_log":volume,
  "aws-security-ext/detective_finding_groups":overlap,
  "aws-security-ext/macie_finding_summary":thresholds,
  "aws-security/guardduty_finding_details":handoff,
  "aws-security/vulnerability_triage":tickets,
};
