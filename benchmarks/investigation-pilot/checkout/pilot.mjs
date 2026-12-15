import {createRequire} from 'node:module';
import {preparePilot,findCapabilities} from '../../../packages/runtime/providers/pilot/host/registry.mjs';
import {createLocalServer} from '../../../packages/runtime/src/server.ts';
import {sample} from './cases.mjs';
const runtime=createRequire(new URL('../../../packages/runtime/package.json',import.meta.url));
const {Client}=runtime('@modelcontextprotocol/sdk/client/index.js');
const {InMemoryTransport}=runtime('@modelcontextprotocol/sdk/inMemory.js');

export function normalize({order,served,payments},scope) {
  const base=({values:v})=>({order:v.order_id,at:Date.parse(v.timestamp)/1000});
  return {scope,orders:order.results.map(r=>({...base(r),ref:r.values.order_id,
      amountMinor:Number(r.values.amount_minor),currency:r.values.currency})),
    requests:served.results.map(r=>({...base(r),ref:r.values.request_id,revision:r.values.revision,route:r.values.route})),
    attempts:payments.map(p=>({order:p.metadata.order_id,ref:p.id,at:Number(p.metadata.event_at),
      currency:p.currency.toUpperCase(),issuer:null,amountMinor:p.status==='succeeded'?p.amount_received:p.amount,
      state:({succeeded:'captured',processing:'pending',requires_payment_method:'failed'})[p.status]}))};
}
const host=evidence=>({selected:['stripe/payment_failure_triage','sentry/deploy_regression_report'],evidence});
export function contract() {
  const found=findCapabilities(host(sample('amber')),'Payment retries failed and recovered by order after deployment');
  if(found.correlation?.by!=='order') throw Error('checkout catalog unavailable');
  return found.correlation;
}
export const save=query=>preparePilot(host(sample('amber')),query).save();

export async function queryResults(e,saved) {
  const session=preparePilot(host(e),saved).open();
  const server=createLocalServer(session.tools);
  const client=new Client({name:'pilot-comparison',version:'1'});
  const [a,b]=InMemoryTransport.createLinkedPair();
  try {
    await server.connect(b);
    await client.connect(a);
    const call=async(name,args)=>{
      const result=await client.callTool({name,arguments:args});
      if(result.isError) throw Error(name+' failed');
      return result.structuredContent.findings;
    };
    const summary=await call('smart_query_saved',{});
    const pages=[];
    let cursor;
    if(summary.matchedOrders>0) do {
      const page=await call('smart_query_page',cursor?{cursor}:{});
      pages.push(page);
      cursor=page.next;
      if(pages.length>1000) throw Error('page budget');
    } while(cursor);
    return {summary,pages};
  } finally { session.close();await client.close();await server.close(); }
}
