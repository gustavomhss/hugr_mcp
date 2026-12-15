import {preparePilot} from '../../../packages/runtime/providers/pilot/host/registry.mjs';
import {api} from './transport.mjs';

const env=Object.fromEntries(['VERCEL_TOKEN','SENTRY_AUTH_TOKEN','STRIPE_SECRET_KEY','MERCADOPAGO_ACCESS_TOKEN','ABACATEPAY_API_KEY'].map(k=>[k,'simulation']));
export async function collect(stores,query,pin,open=api){
  const records=[],reads=[],issues=[];
  for(const store of stores){
    const io=open(store);
    const prepared=preparePilot(store.host,pin??query,64,{clock:()=>1701000000000,env,fetchImpl:io.fetchImpl,
      inferKeys:true,inferOutput:true});
    if(!prepared.plan.ready)throw Error(JSON.stringify(prepared.plan.issues??prepared.plan.missing));
    pin??=prepared.save();
    const session=prepared.open();
    const call=async name=>{
      const result=await session.tools.get(name).invoke({},new AbortController().signal);
      if(!result.structuredContent?.findings)throw Error(result.content?.[0]?.text??'read');
      return result.structuredContent.findings;
    };
    let row=null;
    try{
      const summary=await call('smart_query_saved');
      if(summary.status==='evaluated'&&summary.matchedRows===1){
        const page=await call('smart_query_page');
        if(page.rows.length===1&&!page.next){
          const {trace,...values}=page.rows[0];
          row=values;
        }
      } else issues.push([store.host.scope,summary.status]);
    }catch(error){issues.push([store.host.scope,String(error.message).slice(0,110)]);}
    finally{session.close();}
    if(io.violations.length)throw Error(io.violations.join(','));
    reads.push(io.calls.length);
    records.push({scope:store.host.scope,row});
  }
  return {records,pin,reads,issues};
}
