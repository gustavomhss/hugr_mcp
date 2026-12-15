import {ids} from './cases.mjs';
import {save} from './pilot.mjs';
import {lines,input,run,score} from './evaluate.mjs';
import {oracle} from './oracle.mjs';
import {digest} from './model.mjs';
import {reference} from './reference.mjs';
import plan from './saved.json' with {type:'json'};
import assert from 'node:assert/strict';

const captures=lines(process.argv[2]);
assert.deepEqual(captures.map(c=>c.id),ids);
const saved=save(plan);
const previous=process.argv[3]?lines(process.argv[3]):[];
for(const [i,c] of captures.entries()) {
  const {e,raw}=input(c);
  const truth=oracle(e);
  const start=performance.now();
  const value=reference(e);
  const scriptMs=performance.now()-start;
  if(!previous.some(r=>r.id===c.id&&!r.arm))
    console.log(JSON.stringify({id:c.id,versions:c.versions,elapsedMs:c.elapsedMs,rawHash:digest(raw),
      count:e.orders.length+e.requests.length+e.attempts.length,truth,reference:{value,scriptMs,score:score(value,truth)}}));
  const order=['plain','official','guided'];
  await Promise.all([...order.slice(i%3),...order.slice(0,i%3)].map(async arm=>{
    if(previous.some(r=>r.id===c.id&&r.arm===arm&&r.usage)) return;
    try {
      console.log(JSON.stringify(await run(arm,c,{plain:saved,guided:saved})));
    } catch(e) {
      console.error(c.id,arm,e.message);
      process.exitCode=1;
    }
  }));
}
