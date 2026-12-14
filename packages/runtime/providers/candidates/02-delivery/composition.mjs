// Explicit, host-bound bridge to the real front-01 declarative composer.
import { readFileSync } from "node:fs";
import { isDeepStrictEqual } from "node:util";
import { collectors } from "./index.mjs";
import { focusCatalog } from "./focus.mjs";
import { collectTask, bindTask } from "../../tasks/bind.mjs";
import { exact, need, compile, evaluate, projectCatalog } from "../01-data/composer.mjs";

const recipes=JSON.parse(readFileSync(new URL("./recipes.json",import.meta.url),"utf8"));
const sourceCost=Object.freeze({requests:1,bytes:20000,millis:1000,chargeMinor:0});
export function prepareFocusRecipe(selection){
 exact(selection,["version","recipe","bindings","budget"]);
 need(selection.version===1,"unsupported_recipe");
 const recipe=recipes.find(r=>r.id===selection.recipe);
 need(recipe,"unsupported_recipe");
 const roles=Object.keys(recipe.inputs);exact(selection.bindings,roles);
 const inputs={},catalog=[],bindings={},windows={};
 for(const role of roles){
  const s=selection.bindings[role];exact(s,["provider","population","options"]);
  need(["aws","azure"].includes(s.provider),"invalid_provider");
  need(typeof s.population==="string"&&/^[a-f0-9]{64}$/.test(s.population),"invalid_population");
  const entry=collectors["02-delivery/"+s.provider+"_focus"],options=entry.config.parse(s.options);
  // One immutable snapshot per role, even when both bindings use one provider.
  const id="02-delivery/"+s.provider+"_focus_"+role,name="delivery_"+s.provider+"_focus_"+role;
  const semantic=focusCatalog(options);
  const declaration={...semantic,id,population:s.population,cost:{...sourceCost}};
  inputs[role]={id,entry:{...entry,name},options,semantic,declaration};
  catalog.push(declaration);bindings[role]=id;windows[role]=options.window;
 }
 // Reject mismatched capability, population, cost budget and windows before collection.
 compile(recipe,bindings,catalog,selection.budget,windows);
 return {recipe,inputs,bindings,budget:structuredClone(selection.budget)};
}
export async function runFocusRecipe(selection,{now=Math.floor(Date.now()/1000),signal=new AbortController().signal}={}){
 const p=prepareFocusRecipe(selection),descriptors=[],declarations=[],observations={};
 for(const [role,input] of Object.entries(p.inputs)){
  signal.throwIfAborted();
  const {id,entry,options,semantic,declaration}=input;
  const data=await collectTask({id,entry,kind:entry.kind,options,connection:{}},{now});
  const tool=bindTask(id,entry,data),result=await tool.invoke({},signal);
  const findings=result.structuredContent?.findings;
  need(!result.isError&&result.structuredContent?.protocol==="hugr/observation/1"&&findings,"invalid_observation");
  need(isDeepStrictEqual(findings.answer.catalog,semantic),"semantic_mismatch");
  const {window,value,coverage}=findings.answer.observation;
  need(isDeepStrictEqual(window,options.window),"window_mismatch");
  observations[role]={window,value,coverage,evidence:[findings.sourceSha256]};
  descriptors.push(tool.descriptor);declarations.push({name:entry.name,...declaration});
 }
 const catalog=projectCatalog(descriptors,declarations);
 return evaluate(p.recipe,p.bindings,catalog,p.budget,observations);
}
