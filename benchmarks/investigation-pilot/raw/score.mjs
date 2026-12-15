import {createHash} from 'node:crypto';
import {isDeepStrictEqual as same} from 'node:util';
import {readFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {truth} from './oracle.mjs';
import {fleet,stages,trials} from './fixtures.mjs';
import {runGuest} from './guest.mjs';
import {collect} from './product.mjs';

const hash=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
export const arms=['luna-hugr','astra-hugr','luna-raw','astra-raw'];
export const read=name=>readFileSync(new URL(name,import.meta.url),'utf8');
export function artifact(arm,revision){
  const base='./submissions/'+arm+'-'+revision;
  return {script:read(base+'.js'),...arm.endsWith('hugr')?{query:JSON.parse(read(base+'.json'))}:{}};
}
export async function score(arm,review=false){
  const results=[];
  let pin;
  for(const [i,stage] of stages.entries()){
    const audit=review||i===4;
    if(!review&&audit)pin=undefined;
    const source=artifact(arm,review?'review':audit?'audit':'create');
    for(const variant of trials){
      const input=fleet(i,variant);
      const expected=truth(input,audit);
      const result={stage,variant,hash:hash(source),expected};
      try{
        const {stores,policy}=input;
        if(source.query){
          const r=await collect(stores,source.query,pin);
          pin=r.pin;
          result.digest=pin.digest;
          result.reads=r.reads;
          result.report=(await runGuest(source.script,r.records,policy)).report;
        }else{
          const raw=await runGuest(source.script,stores.map(s=>s.host),policy,stores);
          result.reads=raw.reads;
          result.report=raw.report;
        }
      }catch(error){result.error=error.message.slice(0,180);}
      result.exact=same(result.report,expected);
      result.action=result.report?.decision===expected.decision;
      result.coverage=same(result.report?.unknown,expected.unknown);
      results.push(result);
    }
  }
  return results;
}
export function metrics(results){
  const count=f=>results.filter(f).length;
  return {exact:count(r=>r.exact),decisions:count(r=>r.action),unknown:count(r=>r.coverage),
    failed:count(r=>r.error),reads:results.flatMap(r=>r.reads??[]).reduce((a,b)=>a+b,0),
    stages:stages.map(s=>count(r=>r.stage===s&&r.exact)),
    cycles:trials.filter(t=>results.filter(r=>r.variant===t).every(r=>r.exact)).length};
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
  const all={};
  for(const arm of arms){
    const results=await score(arm,process.argv.includes("--review"));
    all[arm]={metrics:metrics(results),results};
    console.error(arm,all[arm].metrics);
  }
  console.log(JSON.stringify(all,null,2));
}
