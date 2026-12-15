// Optional separate acquisition phase. Use a disposable vendor install.
import {createRequire} from 'node:module';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {join,resolve} from 'node:path';
import {mkdtempSync,writeFileSync,rmSync,readFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import assert from 'node:assert/strict';
import {ids,sample,vendorData,stores,tenant} from './cases.mjs';
const runtime=createRequire(new URL('../../../packages/runtime/package.json',import.meta.url));
const {Client}=runtime('@modelcontextprotocol/sdk/client/index.js');
const {StdioClientTransport}=runtime('@modelcontextprotocol/sdk/client/stdio.js');
const modules=resolve(process.argv[2],'node_modules');
const versions={'@stripe/mcp':'0.2.4','@stripe/agent-toolkit':'0.7.12','@sentry/mcp-server':'4.8.0',nock:'14.0.11',nock13:'13.5.6'};
for(const [name,version] of Object.entries(versions))
  assert.equal(JSON.parse(readFileSync(join(modules,name,'package.json'),'utf8')).version,version);
async function collect(directory,stripe) {
  const file=stripe?'@stripe/mcp/dist/index.js':'@sentry/mcp-server/dist/sentry-mcp.cjs';
  const client=new Client({name:'checkout-comparison',version:'1'});
  const transport=new StdioClientTransport({command:process.execPath,cwd:directory,
    args:['--import',fileURLToPath(new URL('intercept.mjs',import.meta.url)),join(modules,file),...(stripe?['--tools=paymentIntents.read']:[])],
    env:{HOME:directory,STRIPE_SECRET_KEY:'sk_test_synthetic',SENTRY_AUTH_TOKEN:'synthetic',
      SENTRY_HOST:'sentry.invalid',SAMPLE:join(directory,'input.json'),VENDOR_MODULES:pathToFileURL(modules+'/').href}});
  try {
    await client.connect(transport);
    const {tools}=await client.listTools();
    const name=stripe?'list_payment_intents':'search_logs';
    assert.ok(tools.some(t=>t.name===name));
    const call=async args=>{
      const result=await client.callTool({name,arguments:args},undefined,{timeout:12000});
      assert.ok(!result.isError,name+' failed');
      return result.structuredContent??JSON.parse(result.content[0].text);
    };
    if(stripe) return await call({limit:100});
    const logs=(kind,fields)=>call({organizationSlug:'shop',query:'checkout_event:'+kind,limit:100,
      period:'1d',fields:['timestamp','order_id',...fields]});
    return [await logs('order',['amount_minor','currency']),await logs('served',['request_id','revision','route'])];
  } finally { await client.close(); }
}
const multi=process.argv[3]==="stores";
const scale=process.argv[3]==="dense"?await import('../scale-library/dense.mjs'):
  process.argv[3]==="library"?await import('../scale-library/batch.mjs'):null;
for(const id of scale?scale.batches:multi?stores:ids) {
  const data=vendorData(scale?scale.batch(id):multi?tenant(id):sample(id));
  const directory=mkdtempSync(join(tmpdir(),'checkout-'));
  try {
    writeFileSync(join(directory,'input.json'),JSON.stringify(data));
    const start=performance.now();
    const payments=await collect(directory,true);
    const [order,served]=await collect(directory,false);
    const elapsedMs=Math.round(performance.now()-start);
    assert.deepEqual(payments,data.payments);
    for(const [result,expected] of [[order,data.order],[served,data.served]])
      assert.deepEqual(result.results.map(r=>r.values),expected);
    console.log(JSON.stringify({id,versions,elapsedMs,payments,order,served}));
  } finally { rmSync(directory,{recursive:true,force:true}); }
}
