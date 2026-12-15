import {isDeepStrictEqual as same} from 'node:util';
import {readFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {tasks,stress,snapshot} from './cases.mjs';
import {batch} from './batch.mjs';
import {batches,batch as part,combine} from './dense.mjs';
import {oracle} from './oracle.mjs';

export const arms=['saved','official','script'];
export const read=(id,arm)=>JSON.parse(readFileSync(new URL('./sessions/'+id+'-'+arm+'.json',import.meta.url)));
export function grade(id,arm,r){
  const {threshold,...args}=tasks[id]??stress[id];
  const expected=id==='absent'?{decision:'missing'}:oracle(stress[id]?combine(batches.map(part)):batch(snapshot(id)),tasks[id]??stress[id]);
  let answer;
  try{answer=JSON.parse(r.answer);}catch{answer=null;}
  const calls=r.turns.flatMap(t=>t.calls);
  let used=false;
  if(arm==='official')used=!calls.length;
  if(arm==='script')used=calls.some(c=>c.name==='run_script'&&!c.data.error&&same(c.args,args));
  if(arm==='saved'||arm==='wide'){
    const runs=calls.filter(c=>c.name==='run_saved');
    if(id==='absent')used=runs.length===0&&calls.some(c=>c.name==='find_saved'&&c.data.total===0&&same(c.args.windows,args.windows));
    else{
      const report=runs[0]?.data;
      const seq=report?.summary?.match?.sequence;
      const [a,b,c]=args.windows;
      const pages=calls.flatMap(c=>c.data?.pages??[]);
      const ids=pages.flatMap(p=>p.rows.map(r=>r.ref)).sort();
      used=runs.length===1&&same(seq,[{from:'requests',revision:args.revision},
        {from:'attempts',state:'failed',withinSeconds:a},{from:'attempts',state:args.middle,withinSeconds:b},
        {from:'attempts',state:'captured',withinSeconds:c}])&&same(ids,expected.orders??[]);
    }
  }
  const total=k=>r.usage.reduce((n,t)=>n+t[k],0);
  return {exact:used&&r.stop==='answer'&&same(answer,expected),decision:answer?.decision===expected.decision,used,
    calls:calls.length,turns:r.usage.length,errors:calls.filter(c=>c.data?.error).length,
    tokens:total('inputTokens')+total('outputTokens'),ms:total('elapsedMs')};
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
  const report={};
  for(const group of [tasks,stress])for(const arm of group===tasks?arms:[...arms,'wide']){
    const sum={};
    for(const id of Object.keys(group)){
      if(id==='absent')continue;
      const m=grade(id,arm,read(id,arm));
      report[arm+'-'+id]=m;
      for(const [k,v] of Object.entries(m))sum[k]=(sum[k]??0)+Number(v);
    }
    report[arm+(group===tasks?'-initial':'-dense')]=sum;
  }
  report['negative-control']=grade('absent','saved',read('absent','saved'));
  console.table(report);
}
