// Replay only. Restore the exact public catalog projection of bd9ec81,
// including the then-advertised nested cache field, which cannot be selected.
// The MCP client, compiler and execution still run. No recorded answer is fed in.
import {discovery,savedLibrary} from '../../../packages/runtime/providers/pilot/host/discovery.mjs';
import {guides,withTools} from '../autonomous/session.mjs';
import {pool} from './cases.mjs';

export function archived(reuse,plans,fn){
  const f=pool(reuse);
  const host=reuse?savedLibrary(f,plans,{review:true,verifySelection:false}):
    discovery(new Map([['workspace',f]]),guides,{review:true});
  return withTools(host,api=>fn({...api,async call(name,args){
    const data=await api.call(name,args);
    if(name==='list_scopes')for(const scope of data.scopes)delete scope.measurements;
    if(name==='catalog')for(const entry of data.entries??[]){
      if(entry.source!=='vercel/build_cache_health')continue;
      delete entry.measurements['rows[].medianSeconds'];
      entry.measurements['rows[].sameCache.deltaSeconds']={
        metric:'sameCacheChange',unit:'seconds',formula:'current duration - same-cache median',
        positive:'current duration exceeds same-cache median',negative:'current duration is below same-cache median',
        factor:1,unknown:'unknown cache, missing duration or fewer than three matched samples',
      };
    }
    return data;
  }}),{current:true});
}
