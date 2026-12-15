import * as fourth from './fourth/cases.mjs';
import {readFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';

export function summarize(report,arm){
  const all=Object.entries(report).filter(([key])=>key.startsWith(arm+'-'));
  const arms=[...new Set(Object.keys(report).map(k=>k.split('-')[0]))];
  const count=fn=>all.reduce((n,[key,r])=>n+Number(fn(r,key)),0);
  const passed=r=>Object.values(r.held).filter(Boolean).length;
  const stories=[...new Set(all.map(([key])=>key.split("-")[1]))];
  const complete=stories.filter(id=>{
    const story=all.filter(([key])=>key.startsWith(arm+'-'+id+'-'));
    return story.length===5&&story.every(([key,r])=>r.exact&&passed(r)===5&&(!key.endsWith('-provider')||r.substitution));
  });
  return {
    complete:complete.length, stages:all.length, executed:count(r=>r.answer>0),
    rows:count(r=>r.report),action:count(r=>r.decision),exact:count(r=>r.exact),
    hidden:count(passed),hiddenTests:count(r=>Object.keys(r.held).length),
    switches:count(r=>r.substitution===true),
    attempts:count(r=>r.attempts),rejected:count(r=>r.rejected),
    setup:count((r,k)=>k.endsWith('-create')?r.edits:0),
    maintenance:count((r,k)=>k.endsWith('-create')?0:r.edits),
    answers:count(r=>r.answer),total:count(r=>r.tokens),requestMs:count(r=>r.elapsedMs),
    pairedExactTokens:count((r,k)=>arms.every(a=>report[k.replace(/^[^-]+/,a)].exact)?r.tokens:0),
  };
}

if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
  const second=process.argv.includes('--second');
  for(const name of process.argv.includes('--fourth')?['fourth/scores']:process.argv.includes('--third')?['third/scores']:second?['second/scores']:['initial','documented']){
    const report=JSON.parse(readFileSync(new URL(name+'.json',import.meta.url),'utf8'));
    console.log(name);
    console.table(Object.fromEntries((name==='fourth/scores'?fourth.arms:['hugr','js']).map(arm=>[arm,summarize(report,arm)])));
    console.table(Object.fromEntries(Object.entries(report).map(([key,r])=>[key,{
      executed:r.answer>0,rows:r.report,action:r.decision,exact:r.exact,
      missed:Object.keys(r.held).filter(v=>!r.held[v]).join(' '),rejected:r.rejected,
      edits:r.edits,answers:r.answer,tokens:r.tokens,
    }])));
  }
}
