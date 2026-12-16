import { z } from "zod";

const alias = z.string().min(1).max(24).regex(/^[A-Za-z0-9_-]+$/);
const time = z.int().min(0).max(4_102_444_799);
const coverage = z.enum(["complete", "partial", "unavailable", "access_denied", "timeout", "rate_limited"]);

export const description = "Which rules sent repeated notices for one incident, channel and escalation stage in the selected period? Candidates only, without judging necessity or delivery.";
const period = {start:time.describe("Inclusive start in Unix seconds"), end:time.describe("Exclusive end in Unix seconds")};
export const input = z.strictObject({project:alias.describe("Project alias"), ...period}).refine(q => q.start < q.end);
const incident = z.strictObject({id:alias, rule:alias.nullable(), opened:time});
const stage = z.int().min(0).max(99);
const send = z.strictObject({id:alias, incident:alias.nullable(), channel:alias.nullable(), stage:stage.nullable(), at:time,
  subsecondNanos:z.int().min(0).max(999_999_999).optional()});
export const cadences = z.array(z.strictObject({rule:alias,channel:alias,stage,minimumSeconds:time.min(1)}))
  .min(1).max(48).refine(rows => new Set(rows.map(r=>[r.rule,r.channel,r.stage].join(":"))).size===rows.length);
export const source = z.strictObject({
  project:alias, ...period, cadences:cadences.optional(),
  incidents:z.strictObject({coverage,rows:z.array(incident).max(48)}).describe("Incident identities and originating rules, including incidents opened before the export window"),
  sends:z.strictObject({coverage,rows:z.array(send).max(48)}).describe("Distinct sent notifications with stable send IDs"),
}).refine(d => d.start < d.end && d.sends.rows.every(s => s.at >= d.start && s.at < d.end));

const count = z.int().min(0).max(48);
export const answer = z.strictObject({
  state:z.enum(["observed","partial","scope_mismatch","conflict","no_sends"]),
  duplicateSends:count, unmatchedSendIds:z.array(alias).max(48),
  rules:z.array(z.strictObject({rule:alias, linkedSends:count, candidateRepeats:count})).max(48),
  repetitions:z.array(z.strictObject({rule:alias, incident:alias, channel:alias, stage,
    intervalSeconds:z.array(time).min(1).max(47),
    tightestGap:z.strictObject({from:alias,to:alias,seconds:time,nanos:z.int().min(0).max(999_999_999)}).optional(),
    cadenceReplay:z.strictObject({minimumHeld:count,held:z.array(alias).max(47),
      basis:z.enum(["window","observed_subset"])}).optional(),
    cadence:z.strictObject({minimumSeconds:time.min(1),earlyCount:count,
      earlySends:z.array(z.strictObject({send:alias,at:time})).max(47)}).optional(),
    firstSend:alias, laterSends:z.array(alias).min(1).max(47)})).max(24),
});
type Result = z.infer<typeof answer>;
type Send = z.infer<typeof send>;
type Group = {rule:string, incident:string, channel:string, stage:number, sends:Send[]};

export function analyze(query:z.infer<typeof input>,data:z.infer<typeof source>):Result {
  const empty:Result = {state:"scope_mismatch",duplicateSends:0,unmatchedSendIds:[],rules:[],repetitions:[]};
  if (data.project !== query.project || query.start < data.start || query.end > data.end) return empty;
  const incidents = new Map<string,z.infer<typeof incident>>();
  for (const row of data.incidents.rows) {
    const prior = incidents.get(row.id);
    if (prior && (prior.rule !== row.rule || prior.opened !== row.opened)) return {...empty,state:"conflict"};
    incidents.set(row.id,row);
  }
  const distinct = new Map<string,Send>();
  let duplicateSends = 0;
  for (const s of data.sends.rows) {
    const prior = distinct.get(s.id);
    if (prior && (prior.at !== s.at || (prior.subsecondNanos ?? 0) !== (s.subsecondNanos ?? 0) ||
      prior.channel !== s.channel || prior.stage !== s.stage || prior.incident !== s.incident))
      return {...empty,state:"conflict"};
    if (prior && s.at >= query.start && s.at < query.end) duplicateSends++;
    distinct.set(s.id,s);
  }
  const groups = new Map<string,Group>();
  const unmatchedSendIds:string[] = [];
  const selected = [...distinct.values()].filter(s => s.at >= query.start && s.at < query.end)
    .sort((a,b) => a.at-b.at || (a.subsecondNanos ?? 0)-(b.subsecondNanos ?? 0) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  for (const s of selected) {
    const i = s.incident === null ? undefined : incidents.get(s.incident);
    if (i && i.opened > s.at) return {...empty,state:"conflict"};
    if (!i?.rule || !s.channel || s.stage === null) {
      unmatchedSendIds.push(s.id);
      continue;
    }
    const key = [i.rule,i.id,s.channel,s.stage].join(":");
    const group:Group = groups.get(key) ?? {rule:i.rule,incident:i.id,channel:s.channel,stage:s.stage,sends:[]};
    group.sends.push(s);
    groups.set(key,group);
  }
  const partial = data.incidents.coverage !== "complete" || data.sends.coverage !== "complete" || unmatchedSendIds.length > 0;
  const byRule = new Map<string,Result["rules"][number]>();
  const repetitions:Result["repetitions"] = [];
  for (const {rule,incident,channel,stage,sends} of groups.values()) {
    const summary = byRule.get(rule) ?? {rule,linkedSends:0,candidateRepeats:0};
    summary.linkedSends += sends.length;
    summary.candidateRepeats += sends.length-1;
    byRule.set(rule,summary);
    if (sends.length < 2) continue;
    const policy=data.cadences?.find(c=>c.rule===rule && c.channel===channel && c.stage===stage);
    const later=sends.slice(1);
    // Compare exact instants without multiplying epoch seconds by 1e9.
    function gap(from:Send,to:Send) {
      const fraction=(to.subsecondNanos ?? 0)-(from.subsecondNanos ?? 0);
      return {from:from.id,to:to.id,seconds:to.at-from.at-Number(fraction<0),
        nanos:fraction<0 ? fraction+1_000_000_000 : fraction};
    }
    const gaps=later.map((s,i)=>gap(sends[i]!,s));
    const intervalSeconds=gaps.map(g=>g.seconds);
    const tightestGap=gaps.reduce((a,b)=>b.seconds<a.seconds ||
      (b.seconds===a.seconds && b.nanos<a.nanos) ? b : a);
    const repetition:Result["repetitions"][number]={rule,incident,channel,stage,firstSend:sends[0]!.id,
      laterSends:later.map(s=>s.id),intervalSeconds,tightestGap};
    if (policy) {
      const earlySends=later.filter((_,i)=>intervalSeconds[i]!<policy.minimumSeconds).map(s=>({send:s.id,at:s.at}));
      // Keeping the earliest eligible send never delays the next eligibility
      // relative to a later choice. This maximizes the subset left in place.
      let kept=sends[0]!;
      const held:string[]=[];
      for (const s of later) {
        if (gap(kept,s).seconds<policy.minimumSeconds) held.push(s.id);
        else kept=s;
      }
      repetition.cadenceReplay={minimumHeld:held.length,held,basis:partial ? "observed_subset" : "window"};
      repetition.cadence={minimumSeconds:policy.minimumSeconds,earlyCount:earlySends.length,earlySends};
    }
    repetitions.push(repetition);
  }
  const rules = [...byRule.values()].sort((a,b) => b.candidateRepeats-a.candidateRepeats || (a.rule < b.rule ? -1 : a.rule > b.rule ? 1 : 0));
  return {state:partial ? "partial" : selected.length ? "observed" : "no_sends",duplicateSends,unmatchedSendIds,rules,repetitions};
}
