import assert from 'node:assert/strict';
import {generate} from './cases.mjs';
import {reference} from './reference.mjs';
import {queryResults,save} from './pilot.mjs';
import {decide} from './oracle.mjs';
import {digest} from './model.mjs';
import plan from './saved.json' with {type:'json'};

const e=generate(504,'normal',625);
const saved=save(plan);
let start=performance.now();
const scripted=reference(e);
const scriptMs=Math.round(performance.now()-start);
start=performance.now();
const {summary,pages}=await queryResults(e,saved);
const pilotMs=Math.round(performance.now()-start);
const rows=pages.flatMap(p=>p.rows);
assert.equal(rows.length,summary.matchedOrders);
assert.equal(summary.orderValueMinor,scripted.minor);
assert.deepEqual(decide(rows),scripted);
assert.deepEqual(Object.fromEntries(summary.groups.map(g=>[g.key,g.orderValueMinor])),scripted.routes);
const events=new Map([...e.attempts,...e.requests].map(r=>[r.ref,r]));
for(const row of rows) {
  assert.equal(row.trace.length,4);
  for(const [i,witness] of row.trace.entries()) {
    const event=events.get(witness.ref);
    assert.equal(event.order,row.ref);
    assert.equal(event.at,witness.at);
    assert.ok(event.at<=e.scope.cutoff);
    if(!i) assert.equal(event.revision,e.scope.candidate);
    else {
      const delta=event.at-row.trace[i-1].at;
      assert.equal(event.state,i===3?'captured':'failed');
      assert.ok(delta>0&&delta<=[23,41,67][i-1]);
    }
  }
}
console.log(JSON.stringify({orders:e.orders.length,requests:e.requests.length,attempts:e.attempts.length,
  matches:rows.length,minor:summary.orderValueMinor,pages:pages.length,scriptMs,pilotMs,
  pageBytes:Buffer.byteLength(JSON.stringify(pages)),digest:digest(scripted)},null,2));
