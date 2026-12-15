// Exploratory cross-author control, designed after the scored timelines.
// Only the adapter changes. Both consumers keep Astra's unmodified decision
// code. Both use the benchmark GET interface, not a published plugin API.
import {pathToFileURL} from 'node:url';
import {arms} from '../score.mjs';
import {batch,variants} from './months.mjs';
import {revision,evaluate} from './score.mjs';

export async function reuse(){
  const results=[];
  for(const consumer of ['astra-hugr','astra-raw']){
    for(const publisher of arms.filter(arm=>arm!==consumer)){
      const pins=new Map(),reports=[];
      for(let m=2;m<=6;m++){
        const source={...revision(consumer,m),adapter:revision(publisher,m).adapter};
        for(const v of variants){
          const r=await evaluate(batch(m,v),source,pins);
          reports.push({m,v,hash:r.hash,exact:r.exact,decision:r.decision,coverage:r.coverage,
            missedHold:r.missedHold,falseClear:r.falseClear,reads:r.reads,invalid:r.invalid,...r.error&&{error:r.error}});
        }
      }
      results.push({consumer,publisher,reports});
    }
  }
  return results;
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
  console.log(JSON.stringify(await reuse()));
}
