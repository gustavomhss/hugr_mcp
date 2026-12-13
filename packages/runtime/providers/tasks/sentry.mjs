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
    const next = (headers.get("link") ?? "").split(/,\s*(?=<)/).filter(l=>/;\s*rel="next"/.test(l));
    check(next.length===1);
    const match = next[0].match(/^<[^<>]+>;\s*rel="next";\s*results="(true|false)"(?:;\s*cursor="([A-Za-z0-9:._=-]{1,256})")?$/);
    check(match);
    if (match[1]==="false") return {rows,more:false};
    cursor = match[2];
    check(body.length && cursor && !seen.has(cursor));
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
const backlog = {
  name:"sentry_backlog_assignment_review",kind:"direct",
  description:"Which sampled unresolved errors need an owner? Check recent events and assignment history across the project.",
  config:obj({organization,projectId:id,days:z.int().min(1).max(90)}),
  answer:obj({start:time,end:time,moreIssues:z.boolean(),issues:list(obj({
    issue:alias,lastSeen:time.nullable(),owner:assignment,recentEvents:n,moreEvents:z.boolean(),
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
      const consistent=lastSeenUs!==null && lastSeenUs<end*1e6 &&
        (times.length ? lastSeenUs>=Math.max(...times) : lastSeenUs<start*1e6);
      const action=!consistent || conflict ? "confirm" : !times.length ? "cleanup_review" :
        owner==="assigned" ? "owned" : "triage";
      issues.push({issue:ref("g",row.id),lastSeen:lastSeenUs===null ? null : Math.floor(lastSeenUs/1e6),
        owner,recentEvents:times.length,moreEvents:events.more,latestChange:last?.type ?? null,
        changedAt:last ? Math.floor(last.at/1e6) : null,history,action});
    }
    check(unique(issues.map(r=>r.issue)));
    return {start,end,moreIssues:more,issues};
  },
};

const tolerance=z.int().min(0).max(3600);
const forensic = {
  name:"sentry_latest_verified_event",kind:"direct",
  description:"Which event in this bounded issue sample has the latest list time and matching detail identity within tolerance?",
  config:obj({organization,projectId:id,issueId:id,start:time,end:time,toleranceSeconds:tolerance})
    .refine(o=>o.start<o.end && o.end-o.start<=14*86400),
  answer:obj({issue:alias,start:time,end:time,toleranceSeconds:tolerance,moreEvents:z.boolean(),
    selected:alias.nullable(),events:list(obj({event:alias,listPosition:z.int().min(1).max(20),listedUs:n,detailUs:n.nullable(),offsetUs:z.int().nullable(),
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
    return {issue:ref("g",issueId),start,end,toleranceSeconds,moreEvents:more,events,
      selected:events.find(e=>e.reason==="eligible")?.event ?? null};
  },
};

const deployment={organization,release:alias,environment:alias,limit:n};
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
  return manifest.parse(slugs.map(project=>({project,projectId:projectIds.get(project) ?? null})));
}
const baseline = {
  name:"sentry_release_manifest_coverage",kind:"hybrid",evidenceFields:["manifest"],
  kinds:["hybrid","direct"],kindFor:o=>o.releaseProjects ? "direct" : "hybrid",
  description:"Which deployment projects lack a dated unresolved-issue baseline or already exceed the limit in this environment?",
  config:z.union([obj({...deployment,manifest}),obj({...deployment,releaseProjects})]),
  answer:obj({release:alias,environment:alias,observedAt:time,limit:n,minimumTotal:n,exactTotal:n.nullable(),
    missing:list(alias,16),aboveLimit:list(alias,16),projects:list(obj({
      project:alias,count:n.nullable(),basis:z.enum(["exact","at_least","unmapped"]),
      comparison:z.enum(["above","within","unknown"]),
    }),16)}),
  async collect(o,io) {
    const {release,environment,limit}=o;
    const manifest=o.manifest ?? await resolveManifest(o,io);
    const projects=[];
    let minimumTotal=0;
    for (const {project,projectId} of manifest) {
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
    return {release,environment,observedAt:io.now,limit,minimumTotal,projects,
      exactTotal:projects.every(p=>p.basis==="exact") ? minimumTotal : null,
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
const triage={
  name:"sentry_rule_rechecks",kind:"local",
  kinds:["local","hybrid"],kindFor:o=>o.workflowScope ? "hybrid" : "local",
  description:"Which rule lookups would clarify the most incidents in one supplied report?",
  evidenceFields:["incidents","rules","workflowIncidents"],
  config:z.union([obj({report:alias,incidents:keyed(incidentRow,"incident"),rules:keyed(ruleLookup,"requested")})
    .refine(o=>o.incidents.every(i=>i.returnedIncident!==null || i.rule===null)),workflowReport]),
  answer:obj({report:alias,confirmedAbsent:n,unusedRules:list(alias),
    incidents:list(incidentRow.extend({returnedRule:alias.nullable(),reason:z.enum([
      "incident_unknown","incident_mismatch","no_reference","no_lookup","rule_unknown","rule_mismatch","absent","matched",
    ])})),recheck:list(obj({rule:alias,affected:n,incidents:list(alias)}))}),
  async collect(o,io) {
    if (o.workflowScope) o={report:o.report,...await workflowLookups(o,io)};
    const pending=new Map(), used=new Set();
    const incidents=o.incidents.map(row=>{
      const {incident,returnedIncident,rule}=row;
      const gap=returnedIncident===null ? "incident_unknown" : incident!==returnedIncident ? "incident_mismatch" :
        rule===null ? "no_reference" : null;
      if (gap) return {...row,returnedRule:null,reason:gap};
      used.add(rule);
      const lookup=o.rules.find(r=>r.requested===rule);
      const reason=!lookup ? "no_lookup" : lookup.outcome==="unknown" ? "rule_unknown" :
        lookup.outcome==="absent" ? "absent" : lookup.returned===rule ? "matched" : "rule_mismatch";
      if (reason!=="matched" && reason!=="absent") {
        if (!pending.has(rule)) pending.set(rule,[]);
        pending.get(rule).push(incident);
      }
      return {...row,returnedRule:lookup?.returned ?? null,reason};
    });
    const recheck=Array.from(pending,([rule,ids])=>({rule,affected:ids.length,incidents:ids.sort()}))
      .sort((a,b)=>b.affected-a.affected || compare(a.rule,b.rule));
    return {report:o.report,incidents,recheck,confirmedAbsent:incidents.filter(i=>i.reason==="absent").length,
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
const postmortem={
  name:"sentry_incident_phase_review",kind:"local",
  description:"Which recorded incident phase took longest, and which milestones need confirmation across sources?",
  evidenceFields:["transitions","summaries"],
  config:z.union([timeline,wideTimeline]),
  answer:obj({incident:alias,excludedRecords:list(alias),totalSeconds:n.nullable(),
    milestones:list(obj({milestone:z.enum(steps),at:time.nullable(),state:z.enum(["missing","conflict","future","known"]),
      records:list(transition)}),4),outOfOrder:z.boolean(),
    durations:list(obj({phase:z.enum(phases),seconds:n.nullable()}),3),longest:list(z.enum(phases),3)}),
  async collect({incident,transitions},io) {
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
    return {incident,milestones,outOfOrder,totalSeconds:duration(times[0],times[3]),durations,
      longest:durations.filter(d=>d.seconds===peak).map(d=>d.phase),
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
const prevent={
  name:"sentry_prevent_batch_scope",kind:"local",
  description:"Which pending labels belong to the selected repository in authorized offline reports? No exposure assessment.",
  evidenceFields:["batches","labels"],
  config:z.union([preventBatches,flatFindings]),
  answer:obj({repository:alias,inScope:summary.nullable(),review:list(alias,8),
    batches:list(obj({batch:alias,repository:alias.nullable(),scope:z.enum(["matched","external","unknown"]),summary}),8)}),
  async collect(o) {
    const matched=o.batches.filter(b=>b.repository===o.repository);
    const batches=o.batches.map(b=>({batch:b.batch,repository:b.repository,summary:summarize(b.findings),
      scope:b.repository===null ? "unknown" : b.repository===o.repository ? "matched" : "external"}));
    return {repository:o.repository,batches,inScope:matched.length ? summarize(matched.flatMap(b=>b.findings)) : null,
      review:batches.filter(b=>b.scope!=="matched").map(b=>b.batch)};
  },
};

const fixture=rows=>obj({example:alias.nullable(),rows});
const link=obj({error:alias,issue:alias.nullable()});
const sources=["errors","links","index"];
const synthetic={synthetic:z.literal(true),example:alias};
// Consume the two toy exports used by the utility exercises. Only a positive
// presence record can enter the index, regardless of reported issue status.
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
    links:{example:a.replayAlias,rows:a.associations.records.map(r=>({error:r.errorAlias,issue:r.issueAlias}))},
    index:{example:b.replayAlias,rows:b.issues.records.filter(r=>r.presence==="present").map(r=>r.issueAlias)}};
}
const replay={
  name:"sentry_synthetic_replay_check",kind:"local",
  description:"Which simulated error references have matching issue records from the same example? Synthetic fixtures only.",
  evidenceFields:[...sources,"toyReferences","toyIndex"],
  config:z.union([toyPair,obj({...synthetic,
    errors:fixture(list(alias).refine(unique)),links:fixture(keyed(link,"error")),
    index:fixture(list(alias).refine(unique))})]),
  answer:obj({example:alias,origins:obj({errors:alias.nullable(),links:alias.nullable(),index:alias.nullable()}),
    sourceGaps:list(z.enum(sources),3),collisions:list(alias),confirmed:list(alias),unusedLinks:list(alias),
    checks:list(link.extend({result:z.enum(["source_gap","missing_link","unknown_issue","missing_issue","confirmed"])}))}),
  async collect(o,io) {
    if (o.toyReferences) {
      check(o.toyReferences.capturedAt<=io.now);
      o=projectToyPair(o);
    }
    const origins=Object.fromEntries(sources.map(key=>[key,o[key].example]));
    const sourceGaps=sources.filter(key=>origins[key]!==o.example);
    const collisions=new Set();
    const checks=o.errors.rows.map(error=>{
      const row=o.links.rows.find(l=>l.error===error);
      const issue=row?.issue ?? null;
      const found=issue!==null && o.index.rows.includes(issue);
      if (found && sourceGaps.length) collisions.add(issue);
      const result=sourceGaps.length ? "source_gap" : !row ? "missing_link" :
        !issue ? "unknown_issue" : !found ? "missing_issue" : "confirmed";
      return {error,issue,result};
    });
    return {example:o.example,origins,sourceGaps,checks,collisions:[...collisions],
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
