import {newQuickJSWASMModule} from 'quickjs-emscripten';
import {remote} from './months.mjs';

// The vendor adapter has the same read-only interface on both sides. Use
// a separate WASM instance so a raw reducer never re-enters its own VM.
let modulePromise;
async function adapter(services,source){
  if(!source)return {read:(index,path,q)=>services[index].get(path,q),dispose(){}};
  if(Buffer.byteLength(source)>48000)throw Error('adapter_too_large');
  const runtime=await (modulePromise??=newQuickJSWASMModule());
  const vm=runtime.newContext();
  let ticks=0,authorized;
  vm.runtime.setMemoryLimit(32*1024*1024);
  vm.runtime.setMaxStackSize(512*1024);
  vm.runtime.setInterruptHandler(()=>++ticks>6000);
  const raw=vm.newFunction('vendor',req=>{
    const [i,path,q]=JSON.parse(vm.getString(req));
    if(authorized!==i||!Number.isInteger(i))throw Error('store');
    return vm.newString(JSON.stringify(services[i].get(path,q)));
  });
  vm.setProp(vm.global,'vendor',raw);
  raw.dispose();
  try{
    const fn=vm.unwrapResult(vm.evalCode('"use strict";const get=(\n'+source.trim().replace(/;$/,'')+
      '\n)((...args)=>JSON.parse(vendor(JSON.stringify(args))));req=>JSON.stringify(get(...JSON.parse(req)))'));
    return {
      read(index,path,q){
        const req=vm.newString(JSON.stringify([index,path,q]));
        authorized=index;
        try{
          const response=vm.callFunction(fn,vm.undefined,req);
          if(response.error){
            response.error.dispose();
            throw Error('adapter_rejected');
          }
          try{return JSON.parse(vm.getString(response.value));}finally{response.value.dispose();}
        }finally{authorized=undefined;req.dispose();}
      },
      dispose(){fn.dispose();vm.dispose();},
    };
  }catch(error){vm.dispose();throw error;}
}

export async function connect(stores,source){
  const services=stores.map(remote),bridge=await adapter(services,source);
  const channels=services.map(({calls,violations},index)=>{
    const get=(path,q={})=>{
      const response=bridge.read(index,path,q);
      if(!response||response.status!==undefined&&response.status!==200)throw Error('transport');
      return response;
    };
    async function fetchImpl(url,opts){
      if(opts.method!=='GET')throw Error('read only');
      const u=new URL(url),q=Object.fromEntries(u.searchParams);
      if(u.searchParams.has('field'))q.field=u.searchParams.getAll('field');
      const {body,link}=get(u.pathname,q);
      return Response.json(body,{headers:link?{link}:{}});
    }
    return {calls,violations,get,fetchImpl};
  });
  return {channels,dispose:bridge.dispose};
}
