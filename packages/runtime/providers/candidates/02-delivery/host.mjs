// Opt-in launcher support, using the existing runtime rather than a new server.
import { z } from "zod";
import { collectors } from "./index.mjs";
import { createIO } from "./transport.mjs";
import { collectTask, bindTask } from "../../tasks/bind.mjs";

const idSchema=z.enum(Object.keys(collectors));
const selectionSchema=z.strictObject({version:z.literal(1),sources:z.array(z.strictObject({
 id:idSchema,options:z.unknown(),kubernetesOrigin:z.string().max(512).optional()
})).min(1).max(16)});
const fail=code=>{throw Error(code)};
export function prepareSelection(selection){
 const parsed=selectionSchema.parse(selection);
 if(new Set(parsed.sources.map(s=>s.id)).size!==parsed.sources.length)fail("duplicate_source");
 return parsed.sources.map(s=>{
  const entry=collectors[s.id],provider=s.id.split("/")[1],local=entry.kind==="local";
  if((provider==="kubernetes")!==(typeof s.kubernetesOrigin==="string"))fail("invalid_connection");
  if(s.kubernetesOrigin){
   const u=new URL(s.kubernetesOrigin);
   if(u.protocol!=="https:"||u.username||u.password||u.pathname!=="/"||u.search||u.hash)fail("invalid_connection");
  }
  const options=entry.config.parse(s.options);
  return {...s,entry,provider,local,options,tokenVariable:local?null:"HUGR_DELIVERY_"+provider.toUpperCase()+"_TOKEN"};
 });
}
export async function buildDeliveryRegistry(selection,{env=process.env,fetchImpl=fetch,now=Math.floor(Date.now()/1000),signal=AbortSignal.timeout(90000),synthetic=false}={}){
 const prepared=prepareSelection(selection);
 // All host selections and credentials are checked before any provider request.
 for(const s of prepared)if(!s.local&&(typeof env[s.tokenVariable]!=="string"||!/^[!-~]{1,4096}$/.test(env[s.tokenVariable])))fail("not_configured");
 const registry=new Map();
 for(const s of prepared){
  signal.throwIfAborted();
  const entry=synthetic?{...s.entry,description:"SYNTHETIC DATA. "+s.entry.description}:s.entry;
  const connection=s.kubernetesOrigin?{kubernetesOrigin:s.kubernetesOrigin}:{};
  const io=s.local?{now}:createIO(s.provider,{token:env[s.tokenVariable],kubernetesOrigin:s.kubernetesOrigin,signal},{fetchImpl,now});
  const data=await collectTask({id:s.id,entry,kind:entry.kind,options:s.options,connection},io);
  const tool=bindTask(s.id,entry,data);
  registry.set(entry.name,tool);
 }
 return registry;
}
