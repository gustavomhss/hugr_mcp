import { z } from "zod";

const alias = z.string().min(1).max(24).regex(/^[A-Za-z0-9_-]+$/);
const time = z.int().min(0).max(4_102_444_799);
const coverage = z.enum(["complete", "partial", "unavailable", "access_denied", "timeout", "rate_limited"]);

export const description = "Which issues recurred after release despite offsetting new and resolved counts? Uses pre-window history and observed occurrences. No evidence of causation.";
export const input = z.strictObject({
  release:alias.describe("Release alias in the authorized project"),
  environment:alias.describe("Deployment environment alias"),
});
const baseline = z.strictObject({issue:alias,state:z.enum(["unseen","open","resolved","unknown"])});
const event = z.strictObject({id:alias,issue:alias,at:time});
const transition = event.extend({action:z.enum(["resolved","reopened"])});
export const source = z.strictObject({
  release:alias, environment:alias,
  eventVersions:z.strictObject({previous:alias,rows:z.array(z.strictObject({event:alias,version:alias})).max(48)}).optional(),
  start:time.describe("Release time in Unix seconds, inclusive"),
  end:time.describe("Observation cutoff in Unix seconds, exclusive"),
  baseline:z.strictObject({coverage,rows:z.array(baseline).max(32)})
    .describe("State immediately before release. Unseen requires an explicit negative lifetime lookup."),
  occurrences:z.strictObject({coverage,rows:z.array(event).max(48)}),
  transitions:z.strictObject({coverage,rows:z.array(transition).max(48)}),
}).refine(({eventVersions:v,occurrences,release})=>!v || (v.previous!==release &&
  new Set(v.rows.map(r=>r.event)).size===v.rows.length &&
  v.rows.every(r=>(r.version===release || r.version===v.previous) && occurrences.rows.some(e=>e.id===r.event))))
  .refine(d => d.start < d.end && [...d.transitions.rows,...d.occurrences.rows].every(e => e.at >= d.start && e.at < d.end));

const ids = z.array(alias).max(96);
export const answer = z.strictObject({
  state:z.enum(["observed","partial","conflict","scope_mismatch","no_activity"]),
  newIssues:ids, resolvedInWindow:ids, transient:ids, recurring:ids, reopened:ids,
  continuing:ids, insufficientHistory:ids,
  lastRecurrences:z.array(z.strictObject({
    issue:alias,priorResolutionAt:time.nullable(),lastAt:time,
    serving:z.array(z.enum(["release","previous","unknown"])).min(1).max(3),
    subsequentResolutionAt:time.nullable(),followup:z.enum(["no_later_resolution","resolved_again","reopened_again"]),
  })).min(1).max(32).optional(),
  recurringByVersion:z.strictObject({previousVersion:alias,release:ids,previous:ids,unknown:ids}).optional(),
  // 16 baseline-only conflicts (two rows each), plus up to 48 occurrence and 48 transition issues.
  conflictingIssues:z.array(alias).max(112),
  netNewMinusResolved:z.int().min(-48).max(48).nullable(),
});
type Result = z.infer<typeof answer>;
type Event = z.infer<typeof event> & {action:"resolved"|"reopened"|"occurrence"};

export function analyze(query:z.infer<typeof input>,data:z.infer<typeof source>):Result {
  const result:Result = {state:"scope_mismatch",newIssues:[],resolvedInWindow:[],transient:[],recurring:[],
    reopened:[],continuing:[],insufficientHistory:[],conflictingIssues:[],netNewMinusResolved:null};
  if (query.release !== data.release || query.environment !== data.environment) return result;
  const versions = data.eventVersions;
  if (versions) result.recurringByVersion={previousVersion:versions.previous,release:[],previous:[],unknown:[]};
  const conflict = new Set<string>();
  const states = new Map<string,z.infer<typeof baseline>["state"]>();
  for (const row of data.baseline.rows) {
    if (states.has(row.issue) && states.get(row.issue) !== row.state) conflict.add(row.issue);
    states.set(row.issue,row.state);
  }
  const distinct = new Map<string,Event>();
  function record(row:Event) {
    const key = (row.action === "occurrence" ? "event:" : "transition:") + row.id;
    const prior = distinct.get(key);
    if (prior && (prior.issue !== row.issue || prior.at !== row.at || prior.action !== row.action)) {
      conflict.add(prior.issue);
      conflict.add(row.issue);
    }
    distinct.set(key,row);
  }
  for (const row of data.occurrences.rows) record({...row,action:"occurrence"});
  for (const row of data.transitions.rows) record(row);
  const events = [...distinct.values()].sort((a,b) => a.at-b.at);
  const complete = [data.baseline,data.occurrences,data.transitions].every(c => c.coverage === "complete");
  for (const issue of [...new Set(events.map(e => e.issue))].sort()) {
    if (conflict.has(issue)) continue;
    const initial = states.get(issue);
    if (!complete || !initial || initial === "unknown") {
      result.insufficientHistory.push(issue);
      continue;
    }
    const timeline = events.filter(e => e.issue === issue);
    const serving=new Set<"release"|"previous"|"unknown">();
    let resolution:number|null=null;
    let latest:NonNullable<Result["lastRecurrences"]>[number]|undefined;
    let seen = initial !== "unseen";
    let previouslyResolved = initial === "resolved";
    let resolved = false, recurred = false, reopened = false, occurred = false;
    // Resolution and occurrence in the same second have no defensible order.
    for (const e of timeline) {
      if (timeline.some(other => other.at === e.at && other.action !== e.action &&
        (other.action === "resolved" || e.action === "resolved"))) {
        conflict.add(issue);
        break;
      }
      if (e.action === "occurrence") {
        occurred = true;
        seen = true;
        if (previouslyResolved) {
          recurred = true;
          const version=versions?.rows.find(r=>r.event===e.id)?.version;
          const cohort=version===undefined ? "unknown" : version===data.release ? "release" : "previous";
          serving.add(cohort);
          // Preserve all version ties, independent of the source row order.
          if (latest?.lastAt!==e.at) latest={issue,priorResolutionAt:resolution,lastAt:e.at,
            serving:[],subsequentResolutionAt:null,followup:"no_later_resolution"};
          if (!latest.serving.includes(cohort)) latest.serving.push(cohort);
        }
      } else if (!seen || (e.action === "reopened" && !previouslyResolved)) {
        conflict.add(issue);
        break;
      } else if (e.action === "resolved") {
        previouslyResolved = true;
        resolved = true;
        resolution=e.at;
        if (latest) {
          latest.subsequentResolutionAt=e.at;
          latest.followup="resolved_again";
        }
      } else {
        reopened = true;
        if (latest?.subsequentResolutionAt!=null) latest.followup="reopened_again";
      }
    }
    if (conflict.has(issue)) continue;
    if (initial === "unseen" && occurred) {
      result.newIssues.push(issue);
      if (resolved && !recurred && !reopened) result.transient.push(issue);
    }
    if (resolved) result.resolvedInWindow.push(issue);
    if (latest) {
      result.recurring.push(issue);
      latest.serving.sort();
      (result.lastRecurrences ??= []).push(latest);
    }
    for (const group of serving) result.recurringByVersion?.[group].push(issue);
    if (reopened) result.reopened.push(issue);
    if (initial === "open" && occurred && !recurred) result.continuing.push(issue);
  }
  result.conflictingIssues = [...conflict].sort();
  result.state = conflict.size ? "conflict" : !complete || result.insufficientHistory.length ? "partial"
    : events.length ? "observed" : "no_activity";
  if (result.state === "observed" || result.state === "no_activity")
    result.netNewMinusResolved = result.newIssues.length - result.resolvedInWindow.length;
  return result;
}
