// Checkout-only opt-in command. No changes to the published executable or registry.
import { open } from "node:fs/promises";
import { resolve } from "node:path";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { createLocalServer } from "../../../src/server.ts";
import { collectors } from "./index.mjs";
import { buildDeliveryRegistry, prepareSelection } from "./host.mjs";
import { demoInputs } from "./demo.mjs";
import { runFocusRecipe } from "./composition.mjs";
import { z } from "zod";

async function readSelection(path){
 const file=await open(resolve(path),"r");
 try{
  const stat=await file.stat();
  if(!stat.isFile()||stat.size>1024*1024)throw Error("invalid_selection_file");
  const bytes=Buffer.alloc(stat.size+1),read=await file.read(bytes,0,bytes.length,0);
  if(read.bytesRead!==stat.size)throw Error("invalid_selection_file");
  return JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(bytes.subarray(0,read.bytesRead)));
 }finally{await file.close()}
}
try{
 const [mode,path,...rest]=process.argv.slice(2);
 if(rest.length)throw Error("invalid_arguments");
 if(mode==="--schemas"&&!path){
  console.log(JSON.stringify(Object.entries(collectors).map(([id,e])=>({id,kind:e.kind,config:z.toJSONSchema(e.config,{io:"input"})})),null,2));
 }else if(mode==="--preflight"&&path){
  const list=prepareSelection(await readSelection(path));
  console.log(JSON.stringify({providerAccess:"not_checked",sources:list.map(s=>({id:s.id,tokenVariable:s.tokenVariable}))},null,2));
 }else if(mode==="--compose"&&path){
  const result=await runFocusRecipe(await readSelection(path));
  console.log(JSON.stringify(result,null,2));
 }else if((mode==="--demo"&&!path)||(mode==="--serve"&&path)){
  const demo=mode==="--demo"?demoInputs():null;
  const registry=demo?await buildDeliveryRegistry(demo.selection,demo):await buildDeliveryRegistry(await readSelection(path));
  const server=createLocalServer(registry,{instructions:demo?"Synthetic demo only.":"Read-only, host-selected immutable snapshots. Restart to refresh."});
  await server.connect(new StdioServerTransport());
 }else throw Error("invalid_arguments");
}catch{
 process.stderr.write("Delivery candidate failed to start. Check the explicit selection, schema, credentials, or provider response; no secrets logged.\n");
 process.exitCode=1;
}
