import * as fourth from './fourth/cases.mjs';
import * as third from './third/cases.mjs';
import {problems,switches} from './second/cases.mjs';
import assert from 'node:assert/strict';
import {isDeepStrictEqual as same} from 'node:util';
import {readFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {hash} from '../blind/session.mjs';
import {phase} from './run.mjs';
import {execute} from './engine.mjs';
import {stories,stages,variants,change} from './world.mjs';
import {pageSize} from './contract.mjs';
import {sortRows} from './control.mjs';
import {truth} from './oracle.mjs';

export function read(key,dir){
  return JSON.parse(readFileSync(new URL(key+'.json',dir),'utf8'));
}
const providers={...fourth.switches,...third.switches,...switches,release:['sentry','cloudwatch'],credit:['stripe','abacatepay']};
function rows(result){
  return result?.output.status==='withheld'?null:result?.output.pages.flat();
}
function exact(id,i,v,result){
  if(!result||result.provider!==providers[id][Number(i>=3)])return false;
  const actual=rows(result);
  if(actual&&result.output.pages.some((p,n,pages)=>p.length<1||p.length>pageSize(i)||
    (n+1<pages.length&&p.length!==pageSize(i))))return false;
  return same(sortRows(actual),sortRows(truth(id,i,v).rows));
}

export function grade(id,i,r){
  const calls=[...r.attempts,...r.answer?[r.answer]:[]];
  const tokens=t=>t.usage.inputTokens+t.usage.outputTokens;
  const expected=truth(id,i,'visible').decision;
  let answer;
  try{answer=JSON.parse(r.answer?.text);}catch{}
  const report=exact(id,i,'visible',r.result);
  const decision=answer?.decision===expected.decision;
  return {report,decision,exact:report&&same(answer,expected),attempts:r.attempts.length,
    rejected:r.attempts.filter(t=>t.error).length,edits:r.attempts.reduce((s,t)=>s+tokens(t),0),
    answer:r.answer?tokens(r.answer):0,tokens:calls.reduce((s,t)=>s+tokens(t),0),
    elapsedMs:calls.reduce((s,t)=>s+t.usage.elapsedMs,0)};
}

export async function series(arm,id,dir,full=false){
  const result={};
  let prior,previous;
  for(const [i,stage] of stages.entries()){
    const key=[arm,id,stage].join('-'),r=read(key,dir);
    const calls=structuredClone([...r.attempts,...r.answer?[r.answer]:[]]);
    for(const t of calls){
      assert.equal(t.usage.model,'meta/muse-ember-1.1:free');
      assert.equal(t.usage.provider,'Meta');
      assert.equal(t.usage.cost,0);
      assert.ok(t.usage.inputTokens>0&&t.usage.outputTokens>0);
    }
    const replay=await phase(arm,id,i,prior,async prompt=>{
      const t=calls.shift();
      assert.equal(t.promptHash,hash(prompt));
      delete t.error;
      delete t.review;
      return t;
    },full);
    assert.equal(calls.length,0);
    assert.deepEqual(replay.r,r,key);
    if(!change(i))assert.deepEqual(replay.current,prior);
    prior=replay.current;
    const score=grade(id,i,r);
    if(i===3){
      const clean=rs=>rs?.map(({observer,processor,origin,...rest})=>rest);
      score.substitution=!!previous?.result&&score.exact&&result[[arm,id,'policy'].join('-')].exact&&
        previous.result.digest===r.result.digest&&previous.result.provider!==r.result.provider&&
        same(sortRows(clean(rows(previous.result))),sortRows(clean(rows(r.result))));
    }
    previous=r;
    const held={};
    for(const v of variants.slice(1)){
      try{
        const test=r.result?await execute(arm,id,i,v,prior.text,prior.pin):null;
        held[v]=exact(id,i,v,test);
      }catch(e){
        held[v]=false;
        (score.failures??={})[v]=String(e.message).slice(0,160);
      }
    }
    result[key]={hash:hash(r),...score,held};
  }
  return result;
}

export const defaultDir=new URL('./sessions/',import.meta.url);
export async function evaluate(dir=defaultDir,full=false,suite=stories){
  const report={};
  for(const id of suite)for(const arm of fourth.problems.includes(id)?fourth.arms:['hugr','js'])Object.assign(report,await series(arm,id,dir,full));
  return report;
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
  console.log(JSON.stringify(await evaluate(process.argv[2]?pathToFileURL(process.argv[2]+'/'):defaultDir,['--full','--second','--third','--fourth'].includes(process.argv[3]),process.argv[3]==='--fourth'?fourth.problems:process.argv[3]==='--third'?third.problems:process.argv[3]==='--second'?problems:stories),null,2));
}
