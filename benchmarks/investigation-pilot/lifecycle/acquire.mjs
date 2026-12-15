import {collectBatch} from '../../../packages/runtime/providers/session.mjs';
import {resolveAll,readMeasurements} from '../../../packages/runtime/providers/pilot/host/portable.mjs';
import {world,sources} from './world.mjs';

// Both arms share the same local diagnostic/measurement adapters. The script
// sees normalized answers, never a HuGR projection, join or report.
export async function collect(id,f){
  const {host,deps}=f;
  const {measurements,...base}=host;
  const signal=new AbortController().signal;
  const reserveRead=()=>{throw Error('no_remote_reads');};
  const batch=await collectBatch(base,{...deps,signal,reserveRead});
  const out={};
  for(const tool of batch.registry.values()){
    const reply=await tool.invoke({},signal);
    if(reply.isError)throw Error(tool.id);
    out[tool.id]=reply.structuredContent.findings.answer;
  }
  const {selected,issues}=resolveAll(host,sources(id),[],Math.floor(deps.clock()/1000));
  if(issues.length)throw Error(JSON.stringify(issues));
  for(const [key,o] of await readMeasurements(selected,deps,signal,reserveRead))out[key]=o.answer;
  return out;
}

const cached=new Map();
export function readings(id,i,v){
  const key=[id,i,v].join('/');
  if(!cached.has(key)){
    const f=world(id,i,v);
    cached.set(key,collect(id,f).finally(()=>f.cleanup?.()));
  }
  return cached.get(key);
}
