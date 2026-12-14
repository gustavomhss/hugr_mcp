// Candidate-only bridge to the already merged common declarative composer.
// Host explicitly selects source IDs, scope, part and budget. No auto-discovery.
import {createHash} from "node:crypto";
import {compile,evaluate,projectCatalog} from "../01-data/composer.mjs";
import {collectTask,bindTask} from "../../tasks/bind.mjs";
import {collectors} from "./index.mjs";
import {check,count,validateSelection} from "./core.mjs";
const ids=new Set(["03-commerce/stripe_fully_paid","03-commerce/abacatepay_fully_paid"]);
const cap="commerce.order.fully_paid_face_value.v1";
const hash=x=>createHash("sha256").update(JSON.stringify(x)).digest("hex");
const add=xs=>{const n=xs.reduce((s,x)=>s+x,0);check(count(n),"amount_overflow");return n;};
function population(o){
 const units=o.units.map(u=>[u.alias,u.created,u.expectedMinor,u.reference]).sort((a,b)=>a[0]<b[0]?-1:a[0]>b[0]?1:0);
 return hash([o.scope,o.start,o.split,o.end,o.asOf,o.live,o.brlAttested,o.oneTimeAttested,o.noAdjustmentsAttested,units]);
}
function window(o,part){
 check(["whole","before","after"].includes(part),"invalid_config");
 return part==="whole"?[o.start,o.end]:part==="before"?[o.start,o.split]:[o.split,o.end];
}
function declaration(source){
 const {id,options:raw,io,maxChargeMinor}=source;
 check(ids.has(id)&&io&&io.provider===id.split("/")[1].replace("_fully_paid",""),"invalid_config");
 const entry=collectors[id],o=entry.config.parse(raw);
 validateSelection(o,io.now);
 check(io.scope===o.scope,"scope_mismatch");
 check(o.source==="local"||count(maxChargeMinor),"unbounded_cost");
 const requests=o.units.reduce((n,u)=>n+u.ids.length,0);
 check(o.source==="local"||requests<=32,"read_limit");
 const cost={requests:o.source==="local"?1:Math.max(1,requests),bytes:2097152,millis:60000,
   chargeMinor:o.source==="local"?0:maxChargeMinor};
 const e={id,capability:cap,unit:"minor",grain:"commercial_order",timeBasis:"created_at",aggregation:"sum",
   scope:o.scope,currency:"BRL",population:population(o),cost};
 return {entry,o,io,e};
}
function observations(o,data){
 const a=data.answer;
 check(a.scope===o.scope&&a.asOf===o.asOf&&a.window[0]===o.start&&a.window[1]===o.end,"scope_mismatch");
 const complete=a.coverage==="complete"&&a.decision==="comparable";
 const aliases=o.units.map(u=>u.alias);
 if(complete){
   check(o.units.length>0&&o.units.every(u=>u.expectedMinor!==null&&u.expectedMinor>0&&u.reference==="paid"&&u.ids.length===1)&&
     o.brlAttested&&o.oneTimeAttested&&o.noAdjustmentsAttested&&a.evidence.length===aliases.length&&
     new Set(a.evidence).size===aliases.length&&aliases.every(k=>a.evidence.includes(k))&&
     a.value===add(o.units.map(u=>u.expectedMinor)),"conflicting_evidence");
 }else check(a.value===null,"conflicting_evidence");
 return Object.fromEntries(["whole","before","after"].map(part=>{
   const w=window(o,part);
   const value=complete?add(o.units.filter(u=>u.created>=w[0]&&u.created<w[1]).map(u=>u.expectedMinor)):null;
   return [part,{window:w,value,coverage:complete?"complete":"partial",evidence:[data.sourceSha256]}];
 }));
}
export async function runCommerceRecipe({recipe,bindings,sources,parts,budget}){
 check(Array.isArray(sources)&&sources.length>0&&sources.length<=2,"invalid_config");
 const roles=Object.keys(recipe?.inputs??{});
 check(parts&&Object.keys(parts).length===roles.length&&roles.every(r=>Object.hasOwn(parts,r)),"invalid_config");
 const picked=new Map();
 for(const s of sources){
   const v=declaration(s);check(!picked.has(v.e.id),"ambiguous_id");picked.set(v.e.id,v);
 }
 check(new Set(Object.values(bindings)).size===picked.size&&Object.values(bindings).every(id=>picked.has(id)),"invalid_config");
 const windows=Object.fromEntries(roles.map(r=>{
   const v=picked.get(bindings[r]);check(v,"invalid_config");return [r,window(v.o,parts[r])];
 }));
 // Crucially, semantic and budget refusal precedes any provider I/O.
 compile(recipe,bindings,[...picked.values()].map(v=>v.e),budget,windows);
 const decls=[],descs=[],obs=new Map();
 for(const v of picked.values()){
   const kind=v.entry.kindFor(v.o);
   const data=await collectTask({id:v.e.id,entry:v.entry,kind,options:v.o,connection:{}},v.io);
   const tool=bindTask(v.e.id,v.entry,data);
   decls.push({name:tool.descriptor.name,...v.e});descs.push(tool.descriptor);
   obs.set(v.e.id,observations(v.o,data));
 }
 const catalog=projectCatalog(descs,decls);
 const result=evaluate(recipe,bindings,catalog,budget,Object.fromEntries(roles.map(r=>[r,obs.get(bindings[r])[parts[r]]])));
 return result;
}
