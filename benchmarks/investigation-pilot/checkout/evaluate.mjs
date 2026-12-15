import {readFileSync} from 'node:fs';
import {isDeepStrictEqual as same} from 'node:util';
import {pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';
import {ids,sample,vendorData,stores,tenant} from './cases.mjs';
import {normalize,save,queryResults} from './pilot.mjs';
import {ask,answerPrompt,sqlRows,digest} from './model.mjs';
import {oracle,decide} from './oracle.mjs';

export const lines=file=>readFileSync(file,'utf8').trim().split('\n').map(JSON.parse);
export const artifacts=authors=>Object.fromEntries(authors.map(a=>[a.arm,a.valid?a.trials.at(-1).value:null]));
export function input(capture) {
  const {id,order,served,payments}=capture;
  const e=stores.includes(id)?tenant(id):sample(id);
  const normalized=normalize(capture,e.scope);
  const sorted=items=>items.slice().sort((a,b)=>a.ref.localeCompare(b.ref));
  for(const k of ['orders','requests','attempts']) assert.deepEqual(sorted(normalized[k]),sorted(e[k]));
  const raw={order,served,payments};
  assert.deepEqual(vendorData(e).payments,payments);
  return {e:normalized,raw};
}
export const score=(answer,truth)=>({exact:same(answer,truth),decision:answer?.decision===truth.decision,
  total:answer?.minor===truth.minor,orders:same(answer?.orders,truth.orders)});
export async function run(arm,capture,plans) {
  const {id}=capture;
  const {e,raw}=input(capture);
  const truth=oracle(e);
  const started=performance.now();
  let data=raw,calls=0,receipt;
  if(arm==='sql') {
    const rows=sqlRows(plans.sql.sql,e);
    receipt={value:decide(rows)};
  } else if(arm!=='official') {
    data=await queryResults(e,plans[arm]);
    calls=1+data.pages.length;
  }
  const localMs=Math.round(performance.now()-started);
  if(!receipt) receipt=await ask(answerPrompt(arm,e.scope,data));
  return {id,arm,localMs,calls,...receipt,score:score(receipt.value,truth)};
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url) {
  const plans=artifacts(lines(process.argv[2]));
  for(const arm of ['plain','guided']) if(plans[arm]) plans[arm]=save(plans[arm]);
  const captures=lines(process.argv[3]);
  assert.deepEqual(captures.map(c=>c.id),ids);
  for(const [i,c] of captures.entries()) {
    const {e,raw}=input(c);
    console.log(JSON.stringify({id:c.id,versions:c.versions,elapsedMs:c.elapsedMs,rawHash:digest(raw),
      count:e.orders.length+e.requests.length+e.attempts.length,truth:oracle(e)}));
    const order=['plain','official','guided'];
    for(const arm of ['sql',...order.slice(i%3),...order.slice(0,i%3)]) {
      if(arm!=='official'&&!plans[arm]) console.log(JSON.stringify({id:c.id,arm,error:'author',score:score(null,oracle(e))}));
      else console.log(JSON.stringify(await run(arm,c,plans)));
    }
  }
}
