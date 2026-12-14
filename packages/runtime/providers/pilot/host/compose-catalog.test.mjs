// Run every canonical diagnostic through the same declarative code path.
// Use the reviewed synthetic HTTP and AWS boundaries from release qualification.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { caller, checkCommand, checkRequest } from '../../../test/reviewed-operations.mjs';
import { refundTask } from '../../../test/refund-task.mjs';
import { providerSchemas } from '../../session.mjs';
import { catalogEntry } from '../catalog/diagnostics.mjs';
import { findCapabilities, preparePilot } from './registry.mjs';

const read=path=>JSON.parse(readFileSync(new URL(path,import.meta.url)));
const inventory=read('../../../../../catalog/inventory.json').tools.map(t=>t.id).sort();
const build=read('../../../examples/build-growth.json');
const fixtures={'stripe/ops_charge_refund_resolver':refundTask};
for (const group of ['aws-metrics','aws-records','cloudflare','pagerduty','sentry','stripe','supabase','vercel']) {
  for (const file of [group+'.tasks','tasks/'+group+'.examples'])
    Object.assign(fixtures,(await import('../../'+file+'.mjs')).tasks);
}
const env=Object.fromEntries(['STRIPE_SECRET_KEY','SENTRY_AUTH_TOKEN','PAGERDUTY_API_TOKEN',
  'CLOUDFLARE_API_TOKEN','VERCEL_TOKEN','SUPABASE_ACCESS_TOKEN','AWS_ACCESS_KEY_ID',
  'AWS_SECRET_ACCESS_KEY'].map(k=>[k,'synthetic']));
const host=providerSchemas();
test('composition catalog agrees with canonical inventory and provider registry',()=>{
  assert.equal(inventory.length,108);
  assert.deepEqual(catalogEntry().sources,inventory);
  assert.deepEqual(host.map(s=>s.id).sort(),inventory);
  assert.deepEqual(Object.keys(fixtures).sort(),inventory);
});
for (const {id,kind} of host) test('compose '+id,async()=>{
  const {options,query,now,mock,accountId='123456789012',region='us-east-1'}=fixtures[id];
  const [provider]=id.split('/');
  const connection=kind==='local'?{}:provider.startsWith('aws-')?{accountId,region}:
    provider==='pagerduty'?{region:'us'}:provider==='sentry'?{region:'global'}:{};
  const anchor=build.sources.find(s=>s.id!==id);
  const raw={version:1,sources:[{id,options,connection},anchor]};
  const fields=Object.keys(catalogEntry(id).fields);
  const selected=fields.find(key=>!key.includes('[]'))??fields[0];
  assert.equal(findCapabilities(raw,id).diagnostics[0].source,id);
  const intent={operation:'compose',from:[{as:'sample',source:id,args:query},{as:'context',source:anchor.id}],
    select:{sample:'sample.'+selected,project:'context.project'},limit:5};
  let reads=0;
  const deps={env,clock:()=>now*1000,
    async fetchImpl(url,init) {
      checkRequest(id,url,init);
      reads++;
      const params=Object.fromEntries(url.searchParams);
      for (const k of Object.keys(params)) if (url.searchParams.getAll(k).length>1) params[k]=url.searchParams.getAll(k);
      const {body,headers}=await mock({path:url.pathname,query:params});
      return Response.json(body,{headers});
    },
    async run(program,args) {
      assert.equal(program,'aws');
      const [service,operation]=args;
      checkCommand(id,service,operation);
      reads++;
      const input=JSON.parse(args.at(-1));
      return {stdout:JSON.stringify(service==='sts'?caller(accountId):await mock({service,operation,input}))};
    }};
  const saved=preparePilot(raw,intent,32,deps).save();
  const open=preparePilot(raw,JSON.parse(JSON.stringify(saved)),32,deps).open();
  assert.equal(reads,0);
  const call=name=>open.tools.get(name).invoke({},new AbortController().signal);
  try {
    const result=await call('smart_query_saved');
    assert.equal(result.isError,undefined,JSON.stringify(result.content));
    const report=result.structuredContent.findings;
    assert.equal(report.sources[0].source,id);
    assert.equal(report.providerReads,reads);
    assert.equal((await call('smart_query_page')).isError,undefined);
    assert.equal(report.providerReads,reads);
  } finally { open.close(); }
});
