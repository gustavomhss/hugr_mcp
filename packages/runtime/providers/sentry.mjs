import { nextCursor } from "./sentry.pagination.mjs";
import { z } from "zod";
import { analyze as analyzeRecurrence } from "@hugr/sentry/decision/release_regression_analysis";
import { cadences } from "@hugr/sentry/decision/alert_noise_audit";
import { createHash } from "node:crypto";

const alias = z.string().regex(/^[A-Za-z0-9][A-Za-z0-9_-]{0,23}$/);
const id = z.string().regex(/^[1-9][0-9]{0,19}$/);
const label = z.string().min(1).max(200);
const time = z.int().min(0).max(4102444799);
const common = {
  organization: z.string().regex(/^[a-z0-9][a-z0-9-]{0,62}$/),
  projectId: id, environment: alias, start: time, end: time,
};
const valid = o => o.start < o.end && o.end - o.start <= 86400 * 14;
const iso = seconds => new Date(seconds * 1000).toISOString();
const releaseScope = ({release,environment}) => ({release,environment});
const unique = values => new Set(values).size === values.length;
const mapping = max => z.array(z.strictObject({value:label, alias})).min(1).max(max)
  .refine(rows => unique(rows.map(r=>r.value)) && unique(rows.map(r=>r.alias)));

const selectable = max => z.union([mapping(max),z.literal("observed")]);

function check(ok) {
  if (!ok) throw Error("invalid_or_incomplete_sentry_evidence");
}
function lookup(table, value) {
  const row = table.find(r=>r.value === value);
  check(row);
  return row.alias;
}
function key(prefix, raw) {
  check(label.safeParse(raw).success);
  return prefix + createHash("sha256").update(raw).digest("hex").slice(0,22);
}
// A resolver is local to one collection, shared by both windows and all pages.
function resolver(selection,prefix,max) {
  if (selection !== "observed") return raw=>lookup(selection,raw);
  const seen = new Map();
  return raw=>{
    const name = key(prefix,raw);
    check(raw.trim() && (!seen.has(name) || seen.get(name)===raw));
    seen.set(name,raw);
    check(seen.size<=max);
    return name;
  };
}
function at(value, o) {
  check(z.iso.datetime({offset:true}).safeParse(value).success);
  const unix = Math.floor(Date.parse(value)/1000);
  check(unix >= o.start && unix < o.end);
  return unix;
}

// Keep the original scope on every request. Never follow a server URL.
export async function rows(io, o, resource, filters, limit) {
  check(o.end <= io.now);
  const path = '/api/0/organizations/' + o.organization + '/' + resource + '/';
  const result = [], seen = new Set();
  let cursor;
  for (let page = 0; page < 8; page++) {
    const {body,headers} = await io.get(path, {
      environment:o.environment, start:iso(o.start), end:iso(o.end),
      ...(resource==="issues" ? {limit:"16"} : {per_page:"100"}),
      ...filters, ...(cursor ? {cursor} : {}),
    });
    const batch = resource === "events" ? body?.data : body;
    check(Array.isArray(batch) && batch.length <= 100 && batch.length + result.length <= limit);
    check(!cursor || batch.length);
    if (resource==="events") {
      const meta=body.meta;
      check(meta && typeof meta==="object" && !Array.isArray(meta));
      check(meta.dataScanned===undefined || meta.dataScanned==="full");
      if (meta.ingestion!==undefined) {
        const {status,completeThrough}=meta.ingestion;
        check(status==="healthy" && (completeThrough===undefined ||
          (Number.isFinite(completeThrough) && completeThrough>=o.end*1000)));
      }
      const unit=meta.units?.["span.duration"];
      if (filters.dataset==="spans") check(unit==null || unit==="millisecond" || unit==="ms");
    }
    result.push(...batch);
    cursor = nextCursor(headers,check);
    if (!cursor) return result;
    check(!seen.has(cursor) && batch.length);
    seen.add(cursor);
  }
  throw Error("sentry_page_cap");
}

// Both windows need the same bins. Preserve each window's nearest-rank p95
// even when individual routes must share coarser upper bounds.
function observedBounds(windows) {
  const values = windows.map(w=>w.samples.map(s=>Math.ceil(s.ms)).sort((a,b)=>a-b));
  const distinct = [...new Set(values.flat())].sort((a,b)=>a-b);
  if (!distinct.length) return [86400000]; // Empty histogram domain, no samples.
  if (distinct.length<=32) return distinct;
  const bounds = new Set();
  for (let i=1;i<=30;i++) bounds.add(distinct[Math.ceil(i*distinct.length/30)-1]);
  for (const list of values) if (list.length) bounds.add(list[Math.ceil(19*list.length/20)-1]);
  return [...bounds].sort((a,b)=>a-b);
}

const latency = {
  config:z.strictObject({...common, service:alias, split:z.union([time,z.literal("midpoint")]), routes:selectable(16),
    upperMs:z.union([z.literal("observed"),z.array(z.int().min(0).max(86400000)).min(1).max(32)]),
  }).transform(o=>({...o,split:o.split==="midpoint" ? Math.floor((o.start+o.end)/2) : o.split}))
  .refine(o=>valid(o) && o.start < o.split && o.split < o.end &&
    (o.upperMs==="observed" || o.upperMs.every((v,i)=> !i || v > o.upperMs[i-1]))),
  scope:({service,start,split,end})=>({service,start,split,end}),
  async collect(o,io) {
    const {service} = o;
    const windows = [], seen = new Set(), routeName = resolver(o.routes,"r",16);
    for (const [start,end] of [[o.start,o.split],[o.split,o.end]]) {
      const data = await rows(io,{...o,start,end},"events",{
        project:o.projectId, dataset:"spans", query:"span.op:http.server is_transaction:true",
        field:["environment","transaction","transaction.span_id","span.op","span.duration"],
      },800);
      const samples = data.map(row=>{
        const uid = row["transaction.span_id"], ms = row["span.duration"];
        check(row.environment === o.environment && row["span.op"] === "http.server" &&
          typeof uid === "string" && /^[a-f0-9]{16,32}$/i.test(uid) && !seen.has(uid.toLowerCase()));
        seen.add(uid.toLowerCase());
        check(Number.isFinite(ms) && ms>=0 && ms<=86400000 &&
          (o.upperMs==="observed" || ms<=o.upperMs.at(-1)));
        return {route:routeName(row.transaction),ms};
      });
      windows.push({start,end,samples});
    }
    const upperMs = o.upperMs==="observed" ? observedBounds(windows) : o.upperMs;
    const histograms = [];
    for (const {start,end,samples} of windows) {
      const groups = new Map();
      for (const {route,ms} of samples) {
        const bucket = upperMs.findIndex(v=>ms<=v);
        check(bucket>=0);
        if (!groups.has(route)) groups.set(route,{counts:upperMs.map(()=>0),durationsMs:[]});
        const group=groups.get(route);
        group.counts[bucket]++;
        group.durationsMs.push(ms);
      }
      for (const [route,group] of groups) histograms.push({route,start,end,...group});
    }
    return {service,upperMs,histograms,coverage:"complete"};
  }
};

// Custom structured log attributes are selected by host mapping, never by MCP.
const attribute = z.string().regex(/^[a-zA-Z][a-zA-Z0-9_.]{0,63}$/);
function logConfig(extra, names) {
  return z.strictObject({...common, ...extra,
    projectSlug:z.string().regex(/^[a-z0-9][a-z0-9-]{0,62}$/),
    marker:attribute, value:alias, coverage:z.enum(["complete","partial"]),
    fields:z.union([z.strictObject(Object.fromEntries(names.map(n=>[n,attribute]))),
      z.literal("semantic").transform(()=>Object.fromEntries(names.map(n=>[n,n])))]),
  }).refine(o=>valid(o) && unique([o.marker,...Object.values(o.fields)]));
}
export async function logs(o, io, limit, preserveFractions=false, checkoutService) {
  const tag = a=>"tag["+a+", string]";
  const marker = o.marker+':"'+o.value+'"';
  const query = checkoutService === undefined ? marker :
    marker+' checkout_service:"'+alias.parse(checkoutService)+'"';
  const data = await rows(io,o,"events",{
    project:o.projectId,dataset:"logs",query,
    field:["project","environment","timestamp",tag(o.marker),...Object.values(o.fields).map(tag)],
  },limit);
  return data.map(row=>{
    const read = a=>Object.hasOwn(row,tag(a)) ? row[tag(a)] : row[a];
    check(row.environment === o.environment && row.project === o.projectSlug && read(o.marker) === o.value);
    const record = {at:at(row.timestamp,o)};
    if (preserveFractions) {
      const fraction = (row.timestamp.match(/\.(\d+)/)?.[1] ?? "").replace(/0+$/,"");
      check(fraction.length<=9);
      if (fraction) record.subsecondNanos = Number(fraction.padEnd(9,"0"));
    }
    for (const [name,a] of Object.entries(o.fields)) {
      const value = read(a);
      check(label.safeParse(value).success && value.trim());
      record[name] = value;
    }
    return record;
  });
}
const deployment = {
  config:logConfig({release:alias,previous:alias,minimumRequests:z.int().min(1).max(1_000_000).optional(),routes:selectable(12),versions:z.union([mapping(24),z.literal("aliases")])},
    ["request","route","version","withError"]).refine(o=>o.release!==o.previous &&
      (o.versions==="aliases" || [o.release,o.previous].every(a=>o.versions.some(v=>v.alias===a)))),
  scope:releaseScope,
  async collect(o,io) {
    const {release,previous,environment,start,end} = o;
    const versions = o.versions==="aliases" ? [release,previous].map(alias=>({value:alias,alias})) : o.versions;
    const partitions = new Map(), ids = new Set(), routeName = resolver(o.routes,"r",12);
    for (const r of await logs(o,io,800)) {
      check(!ids.has(r.request) && ["true","false"].includes(r.withError));
      ids.add(r.request);
      const route = routeName(r.route), version = lookup(versions,r.version);
      const k = route+":"+version;
      if (!partitions.has(k)) partitions.set(k,{route,version,start,end,requests:0,withError:0});
      const counter = partitions.get(k);
      counter.requests++;
      if (r.withError==="true") counter.withError++;
    }
    check(partitions.size<=24);
    return {deployment:{release,previous,environment,start,end},
      ...(o.minimumRequests && {minimumRequests:o.minimumRequests}),
      traffic:{environment,coverage:o.coverage,counters:[...partitions.values()]}};
  }
};
const alerts = {
  config:logConfig({project:alias,cadences:cadences.optional(),rules:selectable(48),channels:selectable(48)},
    ["send","incident","opened","rule","channel","stage"]).refine(o=>!o.cadences || o.cadences.every(c=>
      (o.rules==="observed" || o.rules.some(r=>r.alias===c.rule)) &&
      (o.channels==="observed" || o.channels.some(r=>r.alias===c.channel)))),
  scope:({project,start,end})=>({project,start,end}),
  async collect(o,io) {
    const {project,start,end} = o;
    const incidents = [], sends = [];
    const rule = resolver(o.rules,"a",48), channel = resolver(o.channels,"c",48);
    for (const r of await logs(o,io,48,true)) {
      check(/^(0|[1-9]\d?)$/.test(r.stage) && /^(0|[1-9]\d{0,9})$/.test(r.opened) && Number(r.opened)<=io.now);
      const incident = key("i",r.incident);
      incidents.push({id:incident,rule:rule(r.rule),opened:Number(r.opened)});
      sends.push({id:key("s",r.send),incident,channel:channel(r.channel),stage:Number(r.stage),at:r.at,
        ...(r.subsecondNanos && {subsecondNanos:r.subsecondNanos})});
    }
    return {project,start,end,...(o.cadences && {cadences:o.cadences}),incidents:{coverage:o.coverage,rows:incidents},sends:{coverage:o.coverage,rows:sends}};
  }
};
const issueState = z.enum(["unknown","unseen","open","resolved"]);
const issueStates = z.array(z.strictObject({issue:alias,state:issueState})).min(1).max(16);
const issueCheckpoint = z.strictObject({
  start:time, end:time, before:issueStates, after:issueStates,
  ids:z.array(z.string().regex(/^[et][a-f0-9]{22}$/)).max(96),
}).refine(c=>valid(c) && unique(c.ids));
const aligned = (o, states) => states.length===o.issues.length &&
  unique(states.map(s=>s.issue)) && states.every(s=>o.issues.some(i=>i.alias===s.issue));

function issueBaseline(o,io) {
  if (!o.carryBaseline) return {rows:o.issues.map(({alias:issue,state})=>({issue,state}))};
  check(io.history);
  const prior = io.history.previous;
  const last = prior && issueCheckpoint.parse(prior.value);
  if (last) check(last.end<=prior.at && aligned(o,last.before) && aligned(o,last.after) &&
    (last.end<=o.start || (last.start===o.start && last.end<=o.end)));
  const adjacent = last?.end===o.start;
  const priorStates = adjacent ? last.after : last?.start===o.start ? last.before : [];
  const rows = o.issues.map(({alias:issue})=>{
    const carried = priorStates.find(s=>s.issue===issue)?.state ?? "unknown";
    const supplied = o.baseline?.rows.find(s=>s.issue===issue)?.state;
    check(!supplied || carried==="unknown" || supplied===carried || supplied==="unknown");
    return {issue,state:supplied ?? carried};
  });
  return {rows,priorIds:adjacent ? last.ids : []};
}

function checkpointIssues(o,io,data,priorIds) {
  const {start,end,baseline,occurrences,transitions} = data;
  const ids = [...new Set([...occurrences.rows.map(e=>e.id),...transitions.rows.map(e=>key("t",e.id))])];
  check(ids.every(i=>!priorIds.includes(i)));
  const answer = analyzeRecurrence(releaseScope(o),data);
  const after = baseline.rows.map(({issue,state})=>{
    // Only an explicit state change establishes a new status. Absence of
    // occurrences in one environment cannot extend a lifetime negative lookup.
    const changes = transitions.rows.filter(t=>t.issue===issue).sort((a,b)=>b.at-a.at);
    const last = changes[0];
    const ambiguous = changes.some(t=>t.action==="resolved" && (
      changes.some(r=>r.at===t.at && r.action==="reopened") ||
      occurrences.rows.some(e=>e.issue===issue && e.at===t.at)));
    if (transitions.coverage!=="complete" || answer.conflictingIssues.includes(issue) || ambiguous) state="unknown";
    else if (last) state=last.action==="resolved" ? "resolved" : "open";
    else if (state==="unseen") state="unknown";
    return {issue,state};
  });
  io.history.save(issueCheckpoint.parse({start,end,before:baseline.rows,after,ids}));
}

// A changing cohort cannot use the fixed-set history key. Only independent
// evidence can establish state at the deployment boundary.
async function windowIssues(o,io) {
  const list = await rows(io,o,"issues",{project:o.projectId,query:"",shortIdLookup:"0"},15);
  const issues = list.map(row=>{
    check(id.safeParse(row?.id).success && row.project?.id===o.projectId);
    const name = key("g",row.id);
    const state = o.baseline?.rows.find(r=>r.issue===name)?.state ?? "unknown";
    return {id:row.id,alias:name,state};
  });
  check(unique(issues.map(i=>i.alias)) && (!o.baseline || aligned({issues},o.baseline.rows)) &&
    o.transitions.rows.every(t=>issues.some(i=>i.alias===t.issue)));
  return {...o,issues};
}

const recurrence = {
  evidenceFields:["baseline","transitions","eventVersions"],
  historyKey:o=>o.carryBaseline ? {
    organization:o.organization, projectId:o.projectId, environment:o.environment,
    issues:o.issues.map(({id,alias})=>({id,alias})).sort((a,b)=>a.id<b.id?-1:1),
  } : null,
  config:z.union([
    z.strictObject({...common,release:alias,issues:z.literal("occurrences_only")}).refine(valid)
      .transform(o=>({...o,issues:"in_window",transitions:{coverage:"unavailable",rows:[]}})),
    z.strictObject({...common,release:alias,
      issues:z.union([z.literal("in_window"),z.array(z.strictObject({id,alias,state:issueState.optional()})).min(1).max(16)]),
      carryBaseline:z.literal(true).optional(),
      eventVersions:z.strictObject({previous:alias,rows:z.array(z.strictObject({
        eventId:z.string().regex(/^[0-9a-f]{32}$/),version:alias,
      })).max(48)}).optional(),
      baseline:z.strictObject({at:time,rows:issueStates}).optional(),
      transitions:z.strictObject({coverage:z.enum(["complete","partial","unavailable"]),rows:z.array(z.strictObject({
        id:alias,issue:alias,at:time,action:z.enum(["resolved","reopened"]),
      })).max(48)}),
    }).refine(o=>{
      const v=o.eventVersions;
      if (v && (v.previous===o.release || !unique(v.rows.map(r=>r.eventId)) ||
        !v.rows.every(r=>r.version===o.release || r.version===v.previous))) return false;
      if (!valid(o) || (o.baseline && o.baseline.at!==o.start) ||
        (o.transitions.coverage==="unavailable" && o.transitions.rows.length) ||
        !o.transitions.rows.every(r=>r.at>=o.start && r.at<o.end)) return false;
      if (o.issues==="in_window") return !o.carryBaseline;
      return unique(o.issues.map(i=>i.id)) && unique(o.issues.map(i=>i.alias)) &&
        (o.carryBaseline ? o.issues.every(i=>i.state===undefined) : o.issues.every(i=>i.state!==undefined) && !o.baseline) &&
        (!o.baseline || aligned(o,o.baseline.rows)) &&
        o.transitions.rows.every(r=>o.issues.some(i=>i.alias===r.issue));
    }),
  ]),
  scope:releaseScope,
  async collect(o,io) {
    const {release,environment,start,end,transitions} = o;
    const occurrences = [];
    const discover = o.issues==="in_window";
    if (discover) o = await windowIssues(o,io);
    const baseline = issueBaseline(o,io);
    check(end <= io.now);
    for (const issue of o.issues) {
      const {body} = await io.get("/api/0/organizations/"+o.organization+"/issues/"+issue.id+"/", {});
      check(body.id===issue.id && body.project?.id===o.projectId);
      const events = await rows(io,o,"issues/"+issue.id+"/events",{},48-occurrences.length);
      for (const e of events) {
        check(e.projectID===o.projectId && e.groupID===issue.id && /^[0-9a-f]{32}$/.test(e.eventID) &&
          Array.isArray(e.tags) && e.tags.filter(t=>t.key==="environment").length===1 &&
          e.tags.some(t=>t.key==="environment" && t.value===environment));
        occurrences.push({issue:issue.alias,id:key("e",e.eventID),at:at(e.dateCreated,o)});
      }
    }
    check(unique(occurrences.map(r=>r.id)));
    const coverage = (discover || o.carryBaseline) && baseline.rows.every(r=>r.state==="unknown") ? "partial" : "complete";
    const data = {release,environment,start,end,transitions,baseline:{coverage,rows:baseline.rows},
      occurrences:{coverage:"complete",rows:occurrences}};
    if (o.eventVersions) {
      const {previous,rows}=o.eventVersions;
      const mapped=rows.map(({eventId,version})=>({event:key("e",eventId),version}));
      check(unique(mapped.map(r=>r.event)) && mapped.every(r=>occurrences.some(e=>e.id===r.event)));
      data.eventVersions={previous,rows:mapped};
    }
    if (o.carryBaseline) checkpointIssues(o,io,data,baseline.priorIds);
    return data;
  }
};
// REL-06 independent census. Count each final request once across the entire
// closed window, not once per bucket. The host must attest that both versions
// and the independent total describe the same final-request population.
export async function collectReleaseCensus(raw,period,io) {
  const o=deployment.config.parse(raw);
  check(o.coverage==="complete" && Number.isSafeInteger(period) && period>=60 && period<=3600 &&
    period%60===0 && o.start%period===0 && o.end%period===0 && (o.end-o.start)/period<=48);
  check(o.versions!=="aliases" && o.versions.length===2 &&
    o.versions.some(v=>v.alias===o.release) && o.versions.some(v=>v.alias===o.previous));
  const buckets=new Map(),seen=new Set();
  for(let at=o.start;at<o.end;at+=period)buckets.set(at,{at,a:0,b:0,total:0});
  for(const r of await logs(o,io,800)){
    check(!seen.has(r.request) && ["true","false"].includes(r.withError));
    seen.add(r.request);
    const v=lookup(o.versions,r.version);
    const bucket=buckets.get(o.start+Math.floor((r.at-o.start)/period)*period);
    check(bucket && (v===o.previous || v===o.release));
    bucket[v===o.previous?"a":"b"]++;
    bucket.total++;
  }
  return [...buckets.values()];
}
export const collectors = {
  "sentry/alert_noise_audit":alerts,
  "sentry/deploy_regression_report":deployment,
  "sentry/latency_spike_investigation":latency,
  "sentry/release_regression_analysis":recurrence,
};
