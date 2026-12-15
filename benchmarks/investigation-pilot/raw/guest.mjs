import {getQuickJS} from 'quickjs-emscripten';
import {api} from './transport.mjs';

// Model text can only execute inside a fresh, bounded WASM guest. No filesystem,
// native imports, user credentials, network or cross-store provider state.
export async function runGuest(text,input,policy,stores){
  if(Buffer.byteLength(text)>48000)throw Error('script_too_large');
  const transports=stores?.map(api);
  let ticks=0;
  const guest=(await getQuickJS()).newContext();
  try{
    guest.runtime.setMemoryLimit(32*1024*1024);
    guest.runtime.setMaxStackSize(512*1024);
    guest.runtime.setInterruptHandler(()=>++ticks>5000);
    if(stores){
      const read=guest.newFunction('read',(index,request)=>{
        const i=guest.getNumber(index);
        if(!Number.isInteger(i)||i<0||i>=transports.length)throw Error('store');
        const [path,q]=JSON.parse(guest.getString(request));
        return guest.newString(JSON.stringify(transports[i].get(path,q)));
      });
      guest.setProp(guest.global,'_read',read);
      read.dispose();
    }
    const args=JSON.stringify([input,policy]);
    const bridge=stores?',(index,path,q={})=>JSON.parse(_read(index,JSON.stringify([path,q])))':'';
    const answer=guest.evalCode('"use strict"; JSON.stringify((\n'+text.trim().replace(/;$/,'')+'\n)(...'+args+bridge+'))');
    if(answer.error){
      try{throw Error(guest.getString(answer.error).slice(0,140));}
      finally{answer.error.dispose();}
    }
    try{
      if(transports?.some(io=>io.violations.length))throw Error('transport contract');
      const value=guest.getString(answer.value);
      if(value.length>100000)throw Error('output_limit');
      return {report:JSON.parse(value),reads:transports?.map(io=>io.calls.length)};
    }finally{answer.value.dispose();}
  }finally{guest.dispose();}
}
