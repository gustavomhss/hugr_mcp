import { nextCursor } from "../sentry.pagination.mjs";
import { createHash } from "node:crypto";
import { z } from "zod";
import { CollectionFailure } from "../transport.mjs";

const obj = z.strictObject;
const alias = z.string().regex(/^[A-Za-z0-9][A-Za-z0-9_-]{0,23}$/);
const id = z.string().regex(/^[1-9][0-9]{0,19}$/);
const eventId = z.string().regex(/^[a-f0-9]{32}$/);
const organization = z.string().regex(/^[a-z0-9][a-z0-9-]{0,62}$/);
const time = z.int().min(0).max(4102444799);
const n = z.int().nonnegative();
const list = (schema,max=32) => z.array(schema).max(max);
const unique = values => new Set(values).size === values.length;
const keyed = (schema,key,max=32) => list(schema,max).refine(rows=>unique(rows.map(row=>row[key])));
const compare = (a,b)=>a<b ? -1 : a>b ? 1 : 0;
const ref = (prefix,raw)=>prefix+createHash("sha256").update(raw).digest("hex").slice(0,22);
const issuePath = o=>"/api/0/organizations/"+o.organization+"/issues/";
const iso = seconds=>new Date(seconds*1000).toISOString();

function check(ok) {
  if (!ok) throw Error("invalid_sentry_evidence");
}

// Sentry can report six fractional digits. Keep them for tolerance comparisons.
function micros(value) {
  if (value===null) return null;
  check(z.iso.datetime({offset:true}).safeParse(value).success);
  const digits = value.match(/\.(\d+)/)?.[1] ?? "";
  check(digits.length<=6);
  const us = Date.parse(value)*1000 + Number(digits.padEnd(6,"0").slice(3));
  check(n.safeParse(us).success);
  return us;
}

// Keep scope fixed, including on continuation. A page cap is an explicit lower bound.
async function pages(io,path,query,maxPages) {
  const rows = [], seen = new Set();
  let cursor;
  for (let i=0;i<maxPages;i++) {
    const {body,headers} = await io.get(path,{...query,...(cursor ? {cursor} : {})});
    check(Array.isArray(body) && body.length<=Number(query.limit ?? query.per_page) && (!cursor || body.length));
    rows.push(...body);
    cursor = nextCursor(headers,check);
    if (!cursor) return {rows,more:false};
    check(!seen.has(cursor) && body.length);
    seen.add(cursor);
  }
  return {rows,more:true};
}

async function openIssues(o,io,project,filters,limit,maxPages) {
  const result = await pages(io,issuePath(o),{
    project,query:"is:unresolved",shortIdLookup:"0",limit,...filters,
  },maxPages);
  for (const row of result.rows) {
    check(id.safeParse(row?.id).success && row.project?.id===project && row.status==="unresolved");
  }
  check(unique(result.rows.map(row=>row.id)));
  return result;
}

function checkEvent(row,projectId,issueId,start,end) {
  check(eventId.safeParse(row?.eventID).success && row.projectID===projectId && row.groupID===issueId);
  const at = micros(row.dateCreated);
  check(at!==null && at>=start*1e6 && at<end*1e6);
  return at;
}

const assignment = z.enum(["assigned","unassigned"]);
const reviewAfterSeconds=z.int().min(1).max(90*86400);
const backlog = {
  name:"sentry_backlog_assignment_review",kind:"direct",
  description:"Which sampled unresolved errors need an owner? Check recent events and assignment history across the project.",
  config:obj({organization,projectId:id,days:z.int().min(1).max(90),reviewAfterSeconds:reviewAfterSeconds.optional()}),
  answer:obj({start:time,end:time,moreIssues:z.boolean(),issues:list(obj({
    issue:alias,lastSeen:time.nullable(),owner:assignment,recentEvents:n,moreEvents:z.boolean(),
    postRemoval:obj({activity:z.enum(["later","earlier","tied","unknown"]),
      latestOffsetUs:z.int().min(-4102444800e6).max(4102444800e6).nullable(),minimumEvents:n.max(101).nullable(),reviewAfterSeconds:reviewAfterSeconds.nullable(),
      reachedReviewAge:z.boolean().nullable()}).optional(),
    eventsSinceRemoval:n.nullable(),removalCountBasis:z.enum(["exact","at_least","unknown"]),
    latestChange:assignment.nullable(),changedAt:time.nullable(),
    history:z.enum(["first_seen_present","partial","conflict"]),
    action:z.enum(["triage","cleanup_review","owned","confirm"]),
  }),12)}),
  async collect(o,io) {
    const end=io.now, start=end-o.days*86400;
    check(start>=0);
    const {rows,more} = await openIssues(o,io,o.projectId,{query:"is:unresolved issue.category:error",sort:"date"},"12",1);
    const issues=[];
    for (const row of rows) {
      check(row.issueCategory===undefined || row.issueCategory==="error");
      const path=issuePath(o)+row.id+"/";
      const lastSeenUs=micros(row.lastSeen);
      check(row.assignedTo===null || (["user","team"].includes(row.assignedTo?.type) && id.safeParse(row.assignedTo.id).success));
      const owner=row.assignedTo===null ? "unassigned" : "assigned";
      const events=await pages(io,path+"events/",{start:iso(start),end:iso(end),per_page:"100"},1);
      const times=events.rows.map(e=>checkEvent(e,o.projectId,row.id,start,end));
      check(unique(events.rows.map(e=>e.eventID)));
      const {body}=await io.get(path+"activities/",{});
      check(Array.isArray(body?.activity) && body.activity.length<=100);
      const changes=[];
      for (const a of body.activity) {
        check(typeof a?.type==="string" && a.type.length);
        if (assignment.safeParse(a.type).success) {
          const at=micros(a.dateCreated);
          check(at!==null);
          changes.push({at,type:a.type});
        }
      }
      changes.sort((a,b)=>b.at-a.at);
      const last=changes[0];
      const conflict=last && (last.type!==owner || last.at>=end*1e6 ||
        changes.some(c=>c.at===last.at && c.type!==last.type));
      const history=conflict ? "conflict" : body.activity.length<100 &&
        body.activity.some(a=>a.type==="first_seen") ? "first_seen_present" : "partial";
      const newest=times.length ? Math.max(...times) : null;
      const consistent=lastSeenUs!==null && lastSeenUs<end*1e6 &&
        (newest===null ? lastSeenUs<start*1e6 : events.more ? lastSeenUs>=newest : lastSeenUs===newest);
      const action=!consistent || conflict ? "confirm" : !times.length ? "cleanup_review" :
        owner==="assigned" ? "owned" : "triage";
      // A tie with the removal has no known order. Retain only strictly later observations.
      const removal=consistent && !conflict && last?.type==="unassigned" ? last.at : null;
      const eventsSinceRemoval=removal===null ? null : times.filter(t=>t>removal).length;
      const removalCountBasis=removal===null ? "unknown" :
        events.more || removal<start*1e6 || times.includes(removal) ? "at_least" : "exact";
      // lastSeen can witness an additional event beyond the capped event page.
      // Only a strictly newer timestamp guarantees a distinct observation.
      const latestOffsetUs=removal===null ? null : lastSeenUs-removal;
      const activity=latestOffsetUs===null ? "unknown" : latestOffsetUs>0 ? "later" :
        latestOffsetUs===0 ? "tied" : "earlier";
      const minimumEvents=removal===null ? null :
        eventsSinceRemoval+Number(activity==="later" && (newest===null || lastSeenUs>newest));
      const postRemoval={activity,latestOffsetUs,minimumEvents,reviewAfterSeconds:o.reviewAfterSeconds ?? null,
        reachedReviewAge:!o.reviewAfterSeconds || latestOffsetUs===null ? null : latestOffsetUs>=o.reviewAfterSeconds*1e6};
      issues.push({postRemoval,eventsSinceRemoval,removalCountBasis,issue:ref("g",row.id),lastSeen:lastSeenUs===null ? null : Math.floor(lastSeenUs/1e6),
        owner,recentEvents:times.length,moreEvents:events.more,latestChange:last?.type ?? null,
        changedAt:last ? Math.floor(last.at/1e6) : null,history,action});
    }
    check(unique(issues.map(r=>r.issue)));
    // Keep the other review queues in place and break ties by original list order.
    const triage=issues.filter(i=>i.action==="triage")
      .sort((a,b)=>(b.eventsSinceRemoval ?? -1)-(a.eventsSinceRemoval ?? -1));
    return {start,end,moreIssues:more,issues:issues.map(i=>i.action==="triage" ? triage.shift() : i)};
  },
};

const tolerance=z.int().min(0).max(3600);
// Only in-window, identity-matched details can enter as tolerance increases.
// At most 20 distinct thresholds can change the set of latest list times.
const clockBand=obj({fromSeconds:tolerance,throughSeconds:tolerance,latestEligible:list(alias,20)});
function clockReview(events,eligible,toleranceSeconds) {
  const candidates=events.filter(e=>e.reason==="eligible" || e.reason==="clock_difference");
  const threshold=e=>Math.ceil(Math.abs(e.offsetUs)/1e6);
  const starts=[...new Set([0,...candidates.map(threshold).filter(t=>t<=3600)])].sort((a,b)=>a-b);
  const bands=[];
  for (const fromSeconds of starts) {
    const admitted=candidates.filter(e=>threshold(e)<=fromSeconds);
    const latestEligible=admitted.filter(e=>e.listedUs===admitted[0].listedUs).map(e=>e.event);
    const prior=bands.at(-1);
    if (prior && prior.latestEligible.join()===latestEligible.join()) continue;
    if (prior) prior.throughSeconds=fromSeconds-1;
    bands.push({fromSeconds,throughSeconds:3600,latestEligible});
  }
  const i=bands.findIndex(b=>b.throughSeconds>=toleranceSeconds);
  const latest=Math.max(...eligible.map(e=>e.detailUs));
  const detailLatest=eligible.filter(e=>e.detailUs===latest).map(e=>e.event).sort();
  const common=detailLatest.filter(event=>bands[i].latestEligible.includes(event));
  return {current:bands[i],tighter:bands[i-1] ?? null,wider:bands[i+1] ?? null,detailLatest,
    agreement:!eligible.length ? "none_eligible" : !common.length ? "disjoint" :
      common.length===detailLatest.length && common.length===bands[i].latestEligible.length ? "same_set" : "partial"};
}
const forensic = {
  name:"sentry_latest_verified_event",kind:"direct",
  description:"Which event in this bounded issue sample has the latest list time and matching detail identity within tolerance?",
  config:obj({organization,projectId:id,issueId:id,start:time,end:time,toleranceSeconds:tolerance})
    .refine(o=>o.start<o.end && o.end-o.start<=14*86400),
  answer:obj({issue:alias,start:time,end:time,toleranceSeconds:tolerance,moreEvents:z.boolean(),
    clockReview:obj({current:clockBand,tighter:clockBand.nullable(),wider:clockBand.nullable(),
      detailLatest:list(alias,20),agreement:z.enum(["none_eligible","same_set","partial","disjoint"])}).optional(),
    latestEligible:list(alias,20),selected:alias.nullable(),events:list(obj({event:alias,listPosition:z.int().min(1).max(20),listedUs:n,detailUs:n.nullable(),offsetUs:z.int().nullable(),
      reason:z.enum(["eligible","event_mismatch","issue_mismatch","missing_time","outside_window","clock_difference"])}),20)}),
  async collect(o,io) {
    const {start,end,toleranceSeconds,issueId,projectId}=o;
    check(end<=io.now);
    const path=issuePath(o)+issueId+"/";
    const {body}=await io.get(path,{});
    check(body?.id===issueId && body.project?.id===projectId);
    const {rows,more}=await pages(io,path+"events/",{start:iso(start),end:iso(end),per_page:"20"},1);
    const events=[];
    for (const row of rows) {
      const listedUs=checkEvent(row,projectId,issueId,start,end);
      const event=ref("e",row.eventID);
      check(!events.some(e=>e.event===event));
      const {body:d}=await io.get(path+"events/"+row.eventID+"/",{collapse:"adjacentEvents"});
      check(d?.projectID===projectId && eventId.safeParse(d.eventID).success && id.safeParse(d.groupID).success);
      const mismatch=d.eventID!==row.eventID ? "event_mismatch" : d.groupID!==issueId ? "issue_mismatch" : null;
      const detailUs=mismatch ? null : micros(d.dateCreated);
      const offsetUs=detailUs===null ? null : detailUs-listedUs;
      const reason=mismatch ?? (detailUs===null ? "missing_time" :
        detailUs<start*1e6 || detailUs>=end*1e6 ? "outside_window" :
        Math.abs(offsetUs)>toleranceSeconds*1e6 ? "clock_difference" : "eligible");
      events.push({event,listPosition:events.length+1,listedUs,detailUs,offsetUs,reason});
    }
    events.sort((a,b)=>b.listedUs-a.listedUs || compare(a.event,b.event));
    const eligible=events.filter(e=>e.reason==="eligible");
    const latestEligible=eligible.filter(e=>e.listedUs===eligible[0].listedUs).map(e=>e.event);
    return {issue:ref("g",issueId),start,end,toleranceSeconds,moreEvents:more,events,latestEligible,
      clockReview:clockReview(events,eligible,toleranceSeconds),
      selected:latestEligible.length===1 ? latestEligible[0] : null};
  },
};

const resolutionBudget=n.max(1_000_000_000);
const deployment={organization,release:alias,environment:alias,limit:n,resolutionBudget:resolutionBudget.optional()};
const manifest=list(obj({project:alias,projectId:id.nullable()}),16).min(1)
  .refine(rows=>unique(rows.map(r=>r.project)) && unique(rows.map(r=>r.projectId).filter(Boolean)));
// Release membership supplies IDs, never the scope of the subsequent issue reads.
const releaseProjects=obj({
  version:z.string().regex(/^[A-Za-z0-9][A-Za-z0-9_.@+-]{0,199}$/),
  slugs:list(alias,15).min(1).refine(unique),
});
async function resolveManifest({organization,releaseProjects:{version,slugs}},io) {
  const {body}=await io.get("/api/0/organizations/"+organization+"/releases/"+encodeURIComponent(version)+"/",{});
  check(body?.version===version && Array.isArray(body.projects) && body.projects.length<=16);
  const projectIds=new Map();
  for (const row of body.projects) {
    check(typeof row?.slug==="string" && row.slug.length && !projectIds.has(row.slug));
    const projectId=typeof row.id==="number" && Number.isSafeInteger(row.id) ? String(row.id) : row.id;
    check(id.safeParse(projectId).success);
    projectIds.set(row.slug,projectId);
  }
  check(unique([...projectIds.values()]));
  const selected=manifest.parse(slugs.map(project=>({project,projectId:projectIds.get(project) ?? null})));
  return {selected,excludedProjects:projectIds.size-selected.filter(p=>p.projectId!==null).length};
}
// With a fixed number of hypothetical resolutions, buying smaller excesses
// first maximizes the number of projects within limit. Unknown costs are
// excluded from the guaranteed set and minimized for the optimistic bound.
function assessBudget(projects,limit,budget) {
  const costs=projects.map(({project,count,basis})=>({project,basis,cost:Math.max(0,(count ?? 0)-limit)}))
    .sort((a,b)=>a.cost-b.cost || compare(a.project,b.project));
  function fit(candidates) {
    let remaining=budget;
    const selected=[];
    for (const {project,cost} of candidates) {
      if (cost>remaining) break;
      selected.push(project);
      remaining-=cost;
    }
    return selected;
  }
  const guaranteed=fit(costs.filter(row=>row.basis==="exact"));
  const optimistic=fit(costs);
  return {budget,guaranteed,optimistic,
    allProjects:guaranteed.length===projects.length ? "within_budget" :
      optimistic.length<projects.length ? "insufficient" : "unknown"};
}
const baseline = {
  name:"sentry_release_manifest_coverage",kind:"hybrid",evidenceFields:["manifest"],
  kinds:["hybrid","direct"],kindFor:o=>o.releaseProjects ? "direct" : "hybrid",
  description:"Which deployment projects lack a dated unresolved-issue baseline or already exceed the limit in this environment?",
  config:z.union([obj({...deployment,manifest}),obj({...deployment,releaseProjects})]),
  answer:obj({release:alias,environment:alias,observedAt:time,limit:n,minimumTotal:n,exactTotal:n.nullable(),
    excludedProjects:n.nullable(),releaseExactTotal:n.nullable(),
    minimumExcess:n.max(3200).optional(),exactExcess:n.max(3200).nullable().optional(),
    budgetReview:obj({budget:resolutionBudget,guaranteed:list(alias,16),optimistic:list(alias,16),
      allProjects:z.enum(["within_budget","insufficient","unknown"])}).optional(),
    missing:list(alias,16),aboveLimit:list(alias,16),projects:list(obj({
      project:alias,count:n.nullable(),basis:z.enum(["exact","at_least","unmapped"]),
      comparison:z.enum(["above","within","unknown"]),
    }),16)}),
  async collect(o,io) {
    const {release,environment,limit}=o;
    const {selected,excludedProjects}=o.manifest ? {selected:o.manifest,excludedProjects:null} : await resolveManifest(o,io);
    const projects=[];
    let minimumTotal=0;
    for (const {project,projectId} of selected) {
      if (!projectId) {
        projects.push({project,count:null,basis:"unmapped",comparison:"unknown"});
        continue;
      }
      const {rows,more}=await openIssues(o,io,projectId,{environment},"100",2);
      const count=rows.length;
      minimumTotal+=count;
      projects.push({project,count,basis:more ? "at_least" : "exact",
        comparison:count>limit ? "above" : more ? "unknown" : "within"});
    }
    const exactTotal=projects.every(p=>p.basis==="exact") ? minimumTotal : null;
    const minimumExcess=projects.reduce((sum,p)=>sum+Math.max(0,(p.count ?? 0)-limit),0);
    return {release,environment,observedAt:io.now,limit,minimumTotal,projects,exactTotal,
      minimumExcess,exactExcess:exactTotal===null ? null : minimumExcess,
      ...(o.resolutionBudget===undefined ? {} : {budgetReview:assessBudget(projects,limit,o.resolutionBudget)}),
      excludedProjects,releaseExactTotal:excludedProjects===0 ? exactTotal : null,
      missing:projects.filter(p=>p.count===null).map(p=>p.project),
      aboveLimit:projects.filter(p=>p.comparison==="above").map(p=>p.project)};
  },
};

const incidentRow=obj({incident:alias,returnedIncident:alias.nullable(),rule:alias.nullable()});
const ruleLookup=obj({requested:alias,returned:alias.nullable(),outcome:z.enum(["found","absent","unknown"])})
  .refine(r=>(r.outcome==="found")===(r.returned!==null));
// A legacy alertRule.id is not a workflow ID. Require explicitly typed source
// references and a separate host allowlist before issuing any point reads.
const workflowReport=obj({
  report:alias,workflowScope:obj({organizationId:id,allowedIds:list(id).min(1).refine(unique)}),
  workflowIncidents:keyed(obj({incident:alias,returnedIncident:alias.nullable(),
    organizationId:id,workflowId:id.nullable()}),"incident"),
}).refine(o=>o.workflowIncidents.every(i=>i.organizationId===o.workflowScope.organizationId &&
  (i.workflowId===null || i.returnedIncident!==null)));
async function workflowLookups({workflowScope:{organizationId,allowedIds},workflowIncidents},io) {
  const incidents=workflowIncidents.map(({incident,returnedIncident,workflowId})=>({
    incident,returnedIncident,rule:workflowId===null ? null : ref("w",workflowId),
  }));
  const rules=[];
  for (const key of allowedIds) {
    if (!workflowIncidents.some(i=>i.incident===i.returnedIncident && i.workflowId===key)) continue;
    const requested=ref("w",key);
    try {
      const {body}=await io.get("/api/0/organizations/"+organizationId+"/workflows/"+key+"/",{});
      check(body?.organizationId===organizationId && body.type==="alert" && id.safeParse(body.id).success);
      rules.push({requested,returned:ref("w",body.id),outcome:"found"});
    } catch (error) {
      if (!(error instanceof CollectionFailure && error.code==="not_found")) throw error;
      rules.push({requested,returned:null,outcome:"unknown"});
    }
  }
  return {incidents,rules};
}
const ruleGroup=obj({rule:alias,affected:n,incidents:list(alias)});
// Each requested alias has at most one recorded return. A connected group
// of mismatches therefore ends at a single target or contains one cycle.
function identityReview(incidents,rules) {
  const edges=new Map();
  for (const row of incidents)
    if (row.reason==="rule_mismatch") edges.set(row.rule,row.returnedRule);
  const groups=[];
  while (edges.size) {
    const ids=new Set([edges.keys().next().value]);
    const requests=[],returns=new Map();
    for (const id of ids) {
      for (const [from,to] of edges) {
        if (from!==id && to!==id) continue;
        ids.add(from).add(to);
        requests.push(from);
        returns.set(to,(returns.get(to) ?? 0)+1);
        edges.delete(from);
      }
    }
    const end=[...ids].find(id=>!requests.includes(id)) ?? null;
    const lookup=rules.find(r=>r.requested===end);
    const terminal=end===null ? "cycle" : !lookup ? "no_lookup" :
      lookup.outcome!=="found" ? lookup.outcome : lookup.returned===end ? "matched" : "unused_mismatch";
    groups.push({requests:requests.sort(),end,terminal,
      sharedReturns:[...returns.keys()].filter(id=>returns.get(id)>1).sort(),
      affected:incidents.filter(i=>i.reason==="rule_mismatch" && ids.has(i.rule)).length});
  }
  return groups.sort((a,b)=>b.affected-a.affected || compare(a.requests[0],b.requests[0]));
}
const triage={
  name:"sentry_rule_rechecks",kind:"local",
  kinds:["local","hybrid"],kindFor:o=>o.workflowScope ? "hybrid" : "local",
  description:"Which rule lookups would clarify the most incidents in one supplied report?",
  evidenceFields:["incidents","rules","workflowIncidents"],
  config:z.union([obj({report:alias,incidents:keyed(incidentRow,"incident"),rules:keyed(ruleLookup,"requested")})
    .refine(o=>o.incidents.every(i=>i.returnedIncident!==null || i.rule===null)),workflowReport]),
  answer:obj({report:alias,confirmedAbsent:n,unusedRules:list(alias),
    identityReview:list(obj({requests:list(alias).min(1),affected:n.min(1).max(32),sharedReturns:list(alias,16),
      end:alias.nullable(),terminal:z.enum(["cycle","no_lookup","unknown","absent","matched","unused_mismatch"])})).optional(),
    incidents:list(incidentRow.extend({returnedRule:alias.nullable(),reason:z.enum([
      "incident_unknown","incident_mismatch","no_reference","no_lookup","outside_scope","rule_unknown","rule_mismatch","absent","matched",
    ])})),recheck:list(ruleGroup),scopeReview:list(ruleGroup)}),
  async collect(o,io) {
    const hybrid=Boolean(o.workflowScope);
    if (hybrid) o={report:o.report,...await workflowLookups(o,io)};
    const pending=new Map(), review=new Map(), used=new Set();
    const incidents=o.incidents.map(row=>{
      const {incident,returnedIncident,rule}=row;
      const gap=returnedIncident===null ? "incident_unknown" : incident!==returnedIncident ? "incident_mismatch" :
        rule===null ? "no_reference" : null;
      if (gap) return {...row,returnedRule:null,reason:gap};
      used.add(rule);
      const lookup=o.rules.find(r=>r.requested===rule);
      const reason=!lookup ? (hybrid ? "outside_scope" : "no_lookup") : lookup.outcome==="unknown" ? "rule_unknown" :
        lookup.outcome==="absent" ? "absent" : lookup.returned===rule ? "matched" : "rule_mismatch";
      if (reason!=="matched" && reason!=="absent") {
        const queue=reason==="outside_scope" ? review : pending;
        if (!queue.has(rule)) queue.set(rule,[]);
        queue.get(rule).push(incident);
      }
      return {...row,returnedRule:lookup?.returned ?? null,reason};
    });
    const rank=queue=>Array.from(queue,([rule,ids])=>({rule,affected:ids.length,incidents:ids.sort()}))
      .sort((a,b)=>b.affected-a.affected || compare(a.rule,b.rule));
    return {report:o.report,incidents,identityReview:identityReview(incidents,o.rules),recheck:rank(pending),scopeReview:rank(review),confirmedAbsent:incidents.filter(i=>i.reason==="absent").length,
      unusedRules:o.rules.map(r=>r.requested).filter(r=>!used.has(r))};
  },
};

const steps=["detected","acknowledged","mitigated","resolved"];
const phases=["detection_to_ack","ack_to_mitigation","mitigation_to_resolution"];
const transition=obj({record:alias,source:alias,incident:alias,milestone:z.enum(steps),at:time});
const timeline=obj({incident:alias,transitions:keyed(transition,"record")});
const milestoneTime=z.union([time,z.iso.datetime({offset:true}).regex(/T\d\d:\d\d:\d\d(?:\.0+)?(?:Z|[+-]\d\d:\d\d)$/)])
  .nullish();
const incidentSummary=obj({record:alias.max(22),source:alias,incident:alias,
  detectedAt:milestoneTime,acknowledgedAt:milestoneTime,mitigatedAt:milestoneTime,resolvedAt:milestoneTime})
  .refine(row=>steps.some(step=>row[step+"At"]!=null));
const wideTimeline=obj({incident:alias,summaries:keyed(incidentSummary,"record")})
  .transform(({incident,summaries})=>({incident,transitions:summaries.flatMap(row=>
    steps.filter(step=>row[step+"At"]!=null).map(milestone=>{
      const value=row[milestone+"At"];
      return {record:row.record+"-"+milestone[0],source:row.source,incident:row.incident,milestone,
        at:typeof value==="number" ? value : Date.parse(value)/1000};
    }))})).pipe(timeline);
// A recheck is sufficient when equal values of the checked milestones imply
// identical longest phases, including ties, across every feasible timeline.
function rechecks(timelines) {
  if (!timelines.length) return {possibleLongest:[],verifyMilestones:null};
  const masks=[...new Set(timelines.map(t=>t.winners))].sort((a,b)=>a-b);
  const subset=(values,mask)=>values.filter((_,i)=>mask & (1<<i));
  const possibleLongest=masks.map(mask=>subset(phases,mask));
  const verifyMilestones=[];
  if (masks.length>1) {
    for (let size=1;size<=steps.length && !verifyMilestones.length;size++) {
      for (let mask=1;mask<16;mask++) {
        const check=subset(steps,mask);
        if (check.length!==size) continue;
        const outcomes=new Map();
        if (timelines.every(({times,winners})=>{
          const key=subset(times,mask).join(",");
          if (outcomes.has(key)) return outcomes.get(key)===winners;
          outcomes.set(key,winners);
          return true;
        })) verifyMilestones.push(check);
      }
    }
  }
  return {possibleLongest,verifyMilestones};
}
// At most 8^4 choices under the 32-record cap. Keep correlated durations
// together so a phase must win strictly on every feasible timeline.
function phaseRanges(milestones,now) {
  const choices=milestones.map(m=>[...new Set(m.records.filter(r=>r.at<=now).map(r=>r.at))]);
  const ranges=phases.map(phase=>({phase,minSeconds:null,maxSeconds:null}));
  const timelines=[];
  for (const a of choices[0]) for (const b of choices[1])
    for (const c of choices[2]) for (const d of choices[3]) {
      if (a>b || b>c || c>d) continue;
      const seconds=[b-a,c-b,d-c];
      for (const [i,value] of seconds.entries()) {
        const r=ranges[i];
        r.minSeconds=Math.min(r.minSeconds ?? value,value);
        r.maxSeconds=Math.max(r.maxSeconds ?? value,value);
      }
      const peak=Math.max(...seconds);
      const winners=seconds.reduce((mask,t,i)=>t===peak ? mask | (1<<i) : mask,0);
      timelines.push({times:[a,b,c,d],winners});
    }
  const review=rechecks(timelines);
  const [first]=review.possibleLongest;
  const dominant=review.possibleLongest.length===1 && first.length===1 ? first[0] : null;
  return {ranges,validTimelines:timelines.length,dominant,...review};
}
// Only the host selects issue IDs. No issue title, note text or user is retained.
async function issueMetadata(scope,issueId,io) {
  const {body}=await io.get(issuePath(scope)+issueId+"/",{collapse:["tags","stats","release"]});
  check(body?.id===issueId && body.project?.id===scope.projectId);
  return body;
}
const interval={organization,projectId:id,start:time,end:time};
const boundedWindow=o=>o.start<o.end && o.end-o.start<=14*86400;
const logTimeline=obj({incident:alias,
  incidentLogs:obj({...interval,projectSlug:organization,environment:alias}).refine(boundedWindow)});
async function loggedMilestones({incident,incidentLogs:scope},io) {
  // Keep the default local task runner independent of the TypeScript analyzers.
  const {logs}=await import("../sentry.mjs");
  const fields={record:"incident.record",source:"incident.source",milestone:"incident.milestone",seconds:"incident.seconds"};
  const rows=await logs({...scope,marker:"incident.alias",value:incident,fields},io,32);
  const transitions=rows.map(({record,source,milestone,seconds,at})=>{
    check(/^(0|[1-9][0-9]{0,9})$/.test(seconds) && Number(seconds)>=scope.start && Number(seconds)<=at);
    return {incident,record:ref("t",record),source:ref("s",source),milestone,at:Number(seconds)};
  });
  return timeline.parse({incident,transitions}).transitions;
}
// A note must itself mark the milestone according to the incident owner.
// Assignment and issue resolution are not incident milestones.
const noteTimeline=obj({incident:alias,issueNotes:obj({...interval,issueId:id,
  markers:keyed(obj({activityId:id,milestone:z.enum(steps)}),"activityId").min(1),
}).refine(boundedWindow),transitions:keyed(transition,"record").optional()})
  .refine(o=>o.issueNotes.markers.length+(o.transitions?.length ?? 0)<=32);
async function noteMilestones({incident,issueNotes:scope,transitions=[]},io) {
  check(scope.end<=io.now);
  await issueMetadata(scope,scope.issueId,io);
  const {body}=await io.get(issuePath(scope)+scope.issueId+"/activities/",{});
  check(Array.isArray(body?.activity) && body.activity.length<=100);
  const records=scope.markers.map(({activityId,milestone})=>{
    const notes=body.activity.filter(a=>a?.id===activityId);
    check(notes.length===1 && notes[0].type==="note");
    const us=micros(notes[0].dateCreated);
    check(us!==null && us>=scope.start*1e6 && us<scope.end*1e6);
    return {incident,record:ref("a",activityId),source:"sentry-note",milestone,at:Math.floor(us/1e6)};
  });
  return timeline.parse({incident,transitions:[...records,...transitions]}).transitions;
}
const postmortem={
  name:"sentry_incident_phase_review",kind:"local",
  kinds:["local","hybrid","direct"],kindFor:o=>o.incidentLogs ? "direct" : o.issueNotes ? "hybrid" : "local",
  description:"Which recorded incident phase took longest, and which milestones need confirmation across sources?",
  evidenceFields:["transitions","summaries"],
  config:z.union([timeline,wideTimeline,logTimeline,noteTimeline]),
  answer:obj({incident:alias,excludedRecords:list(alias),totalSeconds:n.nullable(),
    milestones:list(obj({milestone:z.enum(steps),at:time.nullable(),state:z.enum(["missing","conflict","future","known"]),
      records:list(transition)}),4),outOfOrder:z.boolean(),
    possibleLongest:list(list(z.enum(phases),3).min(1),7).optional(),
    verifyMilestones:list(list(z.enum(steps),4).min(1),6).nullable().optional(),
    validTimelines:n,dominant:z.enum(phases).nullable(),
    ranges:list(obj({phase:z.enum(phases),minSeconds:n.nullable(),maxSeconds:n.nullable()}),3),
    durations:list(obj({phase:z.enum(phases),seconds:n.nullable()}),3),longest:list(z.enum(phases),3)}),
  async collect(o,io) {
    const {incident}=o;
    const transitions=o.incidentLogs ? await loggedMilestones(o,io) :
      o.issueNotes ? await noteMilestones(o,io) : o.transitions;
    const milestones=steps.map(milestone=>{
      const records=transitions.filter(t=>t.incident===incident && t.milestone===milestone);
      const times=[...new Set(records.map(r=>r.at))];
      const state=!times.length ? "missing" : times.length>1 ? "conflict" : times[0]>io.now ? "future" : "known";
      return {milestone,records,state,at:state==="known" ? times[0] : null};
    });
    const times=milestones.map(m=>m.at);
    const known=times.filter(t=>t!==null);
    const outOfOrder=known.some((t,i)=>i>0 && known[i-1]>t);
    const duration=(a,b)=>a===null || b===null || a>b ? null : b-a;
    const durations=phases.map((phase,i)=>({phase,seconds:duration(times[i],times[i+1])}));
    const peak=known.length===4 && !outOfOrder ? Math.max(...durations.map(d=>d.seconds)) : -1;
    const analysis=phaseRanges(milestones,io.now);
    return {incident,milestones,...analysis,outOfOrder,totalSeconds:duration(times[0],times[3]),durations,
      longest:analysis.dominant ? [analysis.dominant] : durations.filter(d=>d.seconds===peak).map(d=>d.phase),
      excludedRecords:transitions.filter(t=>t.incident!==incident).map(r=>r.record)};
  },
};

const finding=obj({finding:alias,state:z.enum(["resolved","pending","unknown"]),
  severity:z.enum(["critical","high","medium","low","unknown"])});
const batch=obj({batch:alias,repository:alias.nullable(),findings:keyed(finding,"finding",16)});
const preventBatches=obj({repository:alias,batches:keyed(batch,"batch",8)})
  .refine(o=>unique(o.batches.flatMap(b=>b.repository===o.repository ? b.findings.map(f=>f.finding) : [])));
const flatFindings=obj({repository:alias,labels:list(finding.extend({batch:alias,repository:alias.nullable()}),128)})
  .transform(({repository,labels},ctx)=>{
    const groups=new Map();
    for (const {batch,repository:source,...row} of labels) {
      if (!groups.has(batch)) groups.set(batch,{batch,repository:source,findings:[]});
      const group=groups.get(batch);
      if (group.repository!==source) {
        ctx.addIssue({code:"custom",message:"Conflicting repository identities in a batch"});
        return z.NEVER;
      }
      group.findings.push(row);
    }
    return {repository,batches:[...groups.values()]};
  }).pipe(preventBatches);
const summary=obj({observed:n,pending:list(alias,128),resolved:n,unknown:n,pendingCritical:n});
function summarize(rows) {
  const pending=rows.filter(r=>r.state==="pending");
  return {observed:rows.length,pending:pending.map(r=>r.finding),resolved:rows.filter(r=>r.state==="resolved").length,
    unknown:rows.filter(r=>r.state==="unknown").length,pendingCritical:pending.filter(r=>r.severity==="critical").length};
}
const findingGroup=obj({batch:alias,findings:list(alias,16).min(1)});
// Assign whole unattributed batches to the repository only when the
// existing uniqueness rule still holds. At most 2^8 possible assignments.
const scopeRange=obj({minimum:n.max(128),maximum:n.max(128),smallestWitness:list(alias,8),requiredForMaximum:list(alias,8)});
function scopeBounds(matched,batches) {
  const known=matched.flatMap(b=>b.findings);
  const ids=new Set(known.map(f=>f.finding));
  const unknown=batches.filter(b=>b.repository===null).sort((a,b)=>compare(a.batch,b.batch));
  const conflictsWithMatched=unknown.filter(b=>b.findings.some(f=>ids.has(f.finding))).map(b=>b.batch);
  const candidates=unknown.filter(b=>!conflictsWithMatched.includes(b.batch));
  const assignments=[];
  for (let mask=0;mask<2**candidates.length;mask++) {
    const chosen=candidates.filter((_,i)=>mask & (1<<i));
    const rows=known.concat(chosen.flatMap(b=>b.findings));
    if (!unique(rows.map(f=>f.finding))) continue;
    const possible=rows.filter(f=>f.state!=="resolved");
    assignments.push({batches:chosen.map(b=>b.batch),pending:possible.length,
      critical:possible.filter(f=>f.severity==="critical" || f.severity==="unknown").length});
  }
  function range(key,minimum) {
    const maximum=Math.max(...assignments.map(a=>a[key]));
    const winners=assignments.filter(a=>a[key]===maximum).map(a=>a.batches)
      .sort((a,b)=>a.length-b.length || compare(a.join(),b.join()));
    return {minimum,maximum,smallestWitness:winners[0],
      requiredForMaximum:winners[0].filter(batch=>winners.every(w=>w.includes(batch)))};
  }
  const base=summarize(known);
  const pending=range("pending",base.pending.length);
  const pendingCritical=range("critical",base.pendingCritical);
  return {pending,pendingCritical,conflictsWithMatched,
    jointlyAttainable:assignments.some(a=>a.pending===pending.maximum && a.critical===pendingCritical.maximum)};
}
// The export must identify repositories in Sentry's organization repository
// namespace. Only the selected name is queried, never a name from the export.
const repositoryReport=obj({
  repositoryScope:obj({organizationId:id,name:z.string().max(200)
    .regex(/^[A-Za-z0-9_-][A-Za-z0-9_.-]*(?:\/[A-Za-z0-9_-][A-Za-z0-9_.-]*)+$/)}),
  sourceBatches:keyed(obj({batch:alias,organizationId:id,repositoryId:id.nullable(),capturedAt:time,
    findings:keyed(finding,"finding",16)}),"batch",8).min(1),
}).refine(o=>o.sourceBatches.every(b=>b.organizationId===o.repositoryScope.organizationId));
async function identifyRepository({repositoryScope:{organizationId,name},sourceBatches},io) {
  check(sourceBatches.every(b=>b.capturedAt<=io.now));
  const {rows,more}=await pages(io,"/api/0/organizations/"+organizationId+"/repos/",
    {query:name,status:"active",per_page:"100"},4);
  check(!more && rows.every(r=>id.safeParse(r?.id).success && typeof r.name==="string" && r.name.trim() &&
    (r.status===undefined || r.status==="active") && (r.organizationId===undefined || r.organizationId===organizationId)));
  check(unique(rows.map(r=>r.id)));
  const exact=rows.filter(r=>r.name===name);
  check(exact.length===1);
  const created=micros(exact[0].dateCreated);
  check(created!==null && sourceBatches.every(b=>created<=b.capturedAt*1e6));
  const key=raw=>ref("r",raw);
  const ids=new Set([exact[0].id,...sourceBatches.map(b=>b.repositoryId).filter(Boolean)]);
  check(unique([...ids].map(key)));
  return preventBatches.parse({repository:key(exact[0].id),
    batches:sourceBatches.map(({batch,repositoryId,findings})=>({
      batch,repository:repositoryId===null ? null : key(repositoryId),findings,
    }))});
}
const prevent={
  name:"sentry_prevent_batch_scope",kind:"local",
  kinds:["local","hybrid"],kindFor:o=>o.repositoryScope ? "hybrid" : "local",
  description:"Which pending labels belong to the selected repository in authorized offline reports? No exposure assessment.",
  evidenceFields:["batches","labels","sourceBatches"],
  config:z.union([preventBatches,flatFindings,repositoryReport]),
  answer:obj({repository:alias,inScope:summary.extend({critical:list(findingGroup,8),needsSeverity:list(findingGroup,8)}).nullable(),review:list(alias,8),
    scopeBounds:obj({pending:scopeRange,pendingCritical:scopeRange,conflictsWithMatched:list(alias,8),
      jointlyAttainable:z.boolean()}).optional(),
    batches:list(obj({batch:alias,repository:alias.nullable(),scope:z.enum(["matched","external","unknown"]),summary}),8)}),
  async collect(o,io) {
    if (o.repositoryScope) o=await identifyRepository(o,io);
    const matched=o.batches.filter(b=>b.repository===o.repository);
    const batches=o.batches.map(b=>({batch:b.batch,repository:b.repository,summary:summarize(b.findings),
      scope:b.repository===null ? "unknown" : b.repository===o.repository ? "matched" : "external"}));
    const pendingByBatch=severity=>matched.map(({batch,findings})=>({batch,
      findings:findings.filter(r=>r.state==="pending" && r.severity===severity).map(r=>r.finding),
    })).filter(group=>group.findings.length);
    return {repository:o.repository,batches,scopeBounds:scopeBounds(matched,o.batches),inScope:matched.length ? {...summarize(matched.flatMap(b=>b.findings)),
      critical:pendingByBatch("critical"),needsSeverity:pendingByBatch("unknown")} : null,
      review:batches.filter(b=>b.scope!=="matched").map(b=>b.batch)};
  },
};

const fixture=rows=>obj({example:alias.nullable(),rows});
const link=obj({error:alias,issue:alias.nullable()});
const sources=["errors","links","index"];
const synthetic={synthetic:z.literal(true),example:alias};
// Keep explicit association, presence and status observations separate from missing records.
const toyOrigin={scopeAlias:alias,replayAlias:alias,capturedAt:time};
const toyLink=obj({errorAlias:alias,outcome:z.enum(["linked","confirmed_unlinked","unknown"]),issueAlias:alias.nullable()})
  .refine(r=>(r.outcome==="linked")===(r.issueAlias!==null));
const toyIssue=obj({issueAlias:alias,presence:z.enum(["present","confirmed_absent","unknown"]),
  status:z.enum(["resolved","unresolved","other","unknown"])}).refine(r=>r.presence==="present" || r.status==="unknown");
const toyPair=obj({...synthetic,scopeAlias:alias,
  toyReferences:obj({...toyOrigin,references:obj({state:z.literal("complete"),errorAliases:list(alias).refine(unique)}),
    associations:obj({state:z.literal("complete"),records:keyed(toyLink,"errorAlias")})}),
  toyIndex:obj({...toyOrigin,issues:obj({state:z.literal("complete"),records:keyed(toyIssue,"issueAlias")})}),
}).refine(o=>o.toyReferences.scopeAlias===o.scopeAlias && o.toyIndex.scopeAlias===o.scopeAlias &&
  o.toyReferences.capturedAt===o.toyIndex.capturedAt);
function projectToyPair({example,toyReferences:a,toyIndex:b}) {
  return {example,errors:{example:a.replayAlias,rows:a.references.errorAliases},
    links:{example:a.replayAlias,rows:a.associations.records.map(r=>({error:r.errorAlias,issue:r.issueAlias,outcome:r.outcome}))},
    index:{example:b.replayAlias,rows:b.issues.records}};
}
// An undecided link costs one record check. It may point to an additional
// unseen issue. A known key needs at most one check across all its errors.
function fixtureReview(checks) {
  const linkChecks=[],groups=new Map();
  for (const {error,issue,result} of checks) {
    if (["missing_link","unknown_link","unknown_issue"].includes(result)) linkChecks.push(error);
    if (result!=="missing_issue" && result!=="unknown_presence") continue;
    if (!groups.has(issue)) groups.set(issue,[]);
    groups.get(issue).push(error);
  }
  const indexChecks=Array.from(groups,([issue,errors])=>({issue,errors:errors.sort()}))
    .sort((a,b)=>b.errors.length-a.errors.length || compare(a.issue,b.issue));
  const minimumChecks=indexChecks.length+linkChecks.length;
  return {linkChecks:linkChecks.sort(),indexChecks,minimumChecks,maximumChecks:minimumChecks+linkChecks.length};
}
// The host owns the issue allowlist for a dedicated synthetic project.
// Links in the CI fixture can only narrow the allowlist, never extend it.
function referencedIssue(fixture,issueAlias) {
  return fixture.associations.records.some(r=>r.issueAlias===issueAlias && fixture.references.errorAliases.includes(r.errorAlias));
}
const syntheticRun=obj({...synthetic,scopeAlias:alias,toyReferences:toyPair.shape.toyReferences,
  syntheticIndex:obj({...interval,example:alias,
    issues:keyed(obj({issueId:id,issueAlias:alias}),"issueId").min(1),
  }).refine(boundedWindow),
}).refine(({scopeAlias,toyReferences:a,syntheticIndex:b})=>scopeAlias===a.scopeAlias && a.capturedAt===b.end &&
  unique(b.issues.map(i=>i.issueAlias)) && b.issues.some(i=>referencedIssue(a,i.issueAlias)));
async function syntheticIssues({example,toyReferences,syntheticIndex:scope},io) {
  check(scope.end<=io.now);
  const records=[];
  for (const {issueAlias,issueId} of scope.issues) {
    if (!referencedIssue(toyReferences,issueAlias)) continue;
    try {
      const row=await issueMetadata(scope,issueId,io);
      const first=micros(row.firstSeen),last=micros(row.lastSeen);
      check(row.issueCategory==="error" && first!==null && last!==null &&
        first>=scope.start*1e6 && first<=last && last<scope.end*1e6);
      check(["unresolved","resolved","ignored","archived"].includes(row.status));
      records.push({issueAlias,presence:"present",status:["resolved","unresolved"].includes(row.status) ? row.status : "other"});
    } catch (error) {
      if (!(error instanceof CollectionFailure && error.code==="not_found")) throw error;
      records.push({issueAlias,presence:"unknown",status:"unknown"});
    }
  }
  return projectToyPair({example,toyReferences,toyIndex:{replayAlias:scope.example,issues:{records}}});
}
const replay={
  name:"sentry_synthetic_replay_check",kind:"local",
  kinds:["local","hybrid"],kindFor:o=>o.syntheticIndex ? "hybrid" : "local",
  description:"Synthetic integration check for error links and issue records from one example. Fictitious data only.",
  evidenceFields:[...sources,"toyReferences","toyIndex"],
  config:z.union([toyPair,syntheticRun,obj({...synthetic,
    errors:fixture(list(alias).refine(unique)),links:fixture(keyed(link,"error")),
    index:fixture(list(alias).refine(unique))})]),
  answer:obj({example:alias,origins:obj({errors:alias.nullable(),links:alias.nullable(),index:alias.nullable()}),
    sourceGaps:list(z.enum(sources),3),collisions:list(alias),confirmed:list(alias),unusedLinks:list(alias),
    fixtureReview:obj({linkChecks:list(alias),indexChecks:list(obj({issue:alias,errors:list(alias).min(1)})),
      minimumChecks:n.max(32),maximumChecks:n.max(64)}).nullable().optional(),
    checks:list(link.extend({outcome:toyLink.shape.outcome.nullable(),presence:toyIssue.shape.presence.nullable(),
      status:toyIssue.shape.status.nullable(),result:z.enum(["source_gap","missing_link","unknown_issue","missing_issue",
        "confirmed_unlinked","unknown_link","unknown_presence","confirmed_absent","confirmed"])}))}),
  async collect(o,io) {
    if (o.syntheticIndex) o=await syntheticIssues(o,io);
    else if (o.toyReferences) {
      check(o.toyReferences.capturedAt<=io.now);
      o=projectToyPair(o);
    } else {
      o={...o,index:{example:o.index.example,rows:o.index.rows.map(issueAlias=>({issueAlias,presence:"present"}))}};
    }
    const origins=Object.fromEntries(sources.map(key=>[key,o[key].example]));
    const sourceGaps=sources.filter(key=>origins[key]!==o.example);
    const collisions=new Set();
    const checks=o.errors.rows.map(error=>{
      const row=o.links.rows.find(l=>l.error===error);
      const issue=row?.issue ?? null;
      const outcome=row?.outcome ?? (issue ? "linked" : null);
      const indexed=o.index.rows.find(r=>r.issueAlias===issue);
      const presence=indexed?.presence ?? null;
      if (presence==="present" && sourceGaps.length) collisions.add(issue);
      const result=sourceGaps.length ? "source_gap" : !row ? "missing_link" :
        outcome==="confirmed_unlinked" ? "confirmed_unlinked" : outcome==="unknown" ? "unknown_link" :
        !issue ? "unknown_issue" : !indexed ? "missing_issue" : presence==="unknown" ? "unknown_presence" :
        presence==="confirmed_absent" ? "confirmed_absent" : "confirmed";
      return {error,issue,outcome,presence,status:indexed?.status ?? null,result};
    });
    return {example:o.example,origins,sourceGaps,checks,collisions:[...collisions],
      fixtureReview:sourceGaps.length ? null : fixtureReview(checks),
      confirmed:checks.filter(c=>c.result==="confirmed").map(c=>c.error),
      unusedLinks:o.links.rows.map(l=>l.error).filter(e=>!o.errors.rows.includes(e))};
  },
};

export const collectors={
  "sentry/error_backlog_overview":backlog,
  "sentry/incident_triage":triage,
  "sentry/issue_triage_and_forensics":forensic,
  "sentry/postmortem_builder":postmortem,
  "sentry/pre_deploy_baseline_snapshot":baseline,
  "sentry/prevent_security_context":prevent,
  "sentry/replay_evidence_harvest":replay,
};
