// Test-only JSON-RPC client; exercises the real MCP stdio transport.
import { spawn } from "node:child_process";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";

export async function withStdio(entry,args,run){
 const env=Object.fromEntries(Object.entries(process.env).filter(([k])=>!/^HUGR_DELIVERY_.*_TOKEN$/.test(k)));
 const child=spawn(process.execPath,[...process.execArgv,fileURLToPath(entry),...args],{env,stdio:["pipe","pipe","pipe"]});
 const lines=createInterface({input:child.stdout}),pending=new Map();
 let id=0,stderr="",failure;
 const rejectAll=error=>{failure=error;for(const p of pending.values())p.reject(error);pending.clear()};
 child.stderr.on("data",d=>{if(stderr.length<8192)stderr+=String(d).slice(0,8192-stderr.length)});
 child.on("error",rejectAll);child.stdin.on("error",rejectAll);
 child.on("exit",(code,signal)=>rejectAll(Error("stdio exited: "+code+"/"+signal)));
 lines.on("line",line=>{
  let message;try{message=JSON.parse(line)}catch{rejectAll(Error("invalid_jsonrpc"));return}
  const p=pending.get(message.id);if(!p)return;
  pending.delete(message.id);
  if(message.error)p.reject(Error("jsonrpc_error"));else p.resolve(message.result);
 });
 const send=message=>child.stdin.write(JSON.stringify(message)+"\n");
 const call=(method,params)=>new Promise((resolve,reject)=>{
  if(failure){reject(failure);return}
  const current=++id,timer=setTimeout(()=>{pending.delete(current);reject(Error("stdio_timeout"))},10000);
  pending.set(current,{resolve:value=>{clearTimeout(timer);resolve(value)},reject:error=>{clearTimeout(timer);reject(error)}});
  send({jsonrpc:"2.0",id:current,method,params});
 });
 try{
  const init=await call("initialize",{protocolVersion:"2025-03-26",capabilities:{},clientInfo:{name:"delivery-test",version:"1"}});
  assert.ok(init.serverInfo);send({jsonrpc:"2.0",method:"notifications/initialized"});
  await run({call});
  assert.equal(stderr,"");
 }finally{
  rejectAll(Error("stdio_closed"));
  lines.close();child.stdin.end();child.kill();
 }
}
