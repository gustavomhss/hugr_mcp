// No access to the fixture generator. The hand-calculated expectations
// and assertion logic stay out of the model-facing conversation.
import { isDeepStrictEqual as same } from 'node:util';
import { execute } from './authoring.mjs';

const basket=['basket',50,5,'persistent'];
const offers=['offers',75,8,'persistent'];
const gift=['gift',50,7,'persistent'];
const login=['login',100,9,'persistent'];
const cases={
  base:[[basket,offers],[offers]],
  shift:[[gift,login],[gift,login]],
  zero:[[basket,offers],[offers]],
  monitor:null,baseline:null,revised:null,
};
const expectedAnswer={at3:['basket','offers'],at6:['offers'],monitorMinutes:2,monitorCauseProven:false};
const columns=[
  ['sentry/deploy_regression_report','windows[].route'],
  ['sentry/deploy_regression_report','windows[].deltaPercentagePoints'],
  ['sentry/latency_spike_investigation','routes[].recentSamples'],
  ['vercel/route_exposure_audit','rows[].destination'],
  ['cloudflare/incident_triage','interruptedMinutes'],
];
function check(report,index,mode,saved) {
  if (report.sampleFloor!==[3,6][index]) return false;
  if (cases[mode]===null) {
    return report.status==='inconclusive' && report.gaps.length>0 &&
      report.matchedRows===null && report.rows.length===0;
  }
  const {from,select}=saved.intent;
  const keys=columns.map(([source,path],i)=>{
    const alias=from.find(s=>s.source===source)?.as;
    const refs=i===0?from.filter(s=>s.on).map(s=>s.as+'.'+s.on[0]):[alias+'.'+path];
    return Object.keys(select).find(k=>refs.includes(select[k]));
  });
  if (!keys.every(Boolean)) return false;
  const actual=report.rows.map(row=>keys.map(k=>row[k])).sort(([a],[b])=>a.localeCompare(b));
  const wanted=cases[mode][index].map(row=>[...row,mode==='zero'?0:2]);
  return report.status==='evaluated' && !report.gaps.length &&
    report.matchedRows===wanted.length && same(actual,wanted);
}

export async function assess({run,answer}) {
  const outcomes={};
  let frozen;
  for (const mode of Object.keys(cases)) {
    const {reports,requests,saved,calls}=await execute(frozen??run,mode);
    frozen??=saved;
    outcomes[mode]={toolCalls:calls.length,sameDigest:saved.digest===frozen.digest,
      singleCollection:same(requests.sort(),['after','before','release']),
      decisions:reports.map((report,index)=>check(report,index,mode,saved))};
  }
  const decision=Array.isArray(answer?.at3) && Array.isArray(answer?.at6) &&
    same({...answer,at3:[...answer.at3].sort(),at6:[...answer.at6].sort()},expectedAnswer);
  return {digest:frozen.digest,decision,outcomes,pass:decision && Object.values(outcomes).every(t=>
    t.sameDigest && t.singleCollection && t.decisions.length===2 && t.decisions.every(Boolean))};
}
