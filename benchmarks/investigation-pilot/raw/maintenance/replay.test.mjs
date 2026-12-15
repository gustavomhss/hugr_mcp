import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import {arms} from '../score.mjs';
import {timeline,totals} from './score.mjs';
import {batch,expected,variants,months} from './months.mjs';
import {reuse} from './reuse.mjs';

const receipt=name=>JSON.parse(readFileSync(new URL('./receipts/'+name+'.json',import.meta.url),'utf8'));
test('independent cases cover full fleets, action classes, unknowns and equality',()=>{
  const decisions={hold:0,clear:0,investigate:0};
  let unavailable=0;
  for(let m=1;m<months.length;m++){
    const fleets=variants.map(v=>batch(m,v));
    assert.equal(fleets.flatMap(f=>f.stores).length,40);
    for(const input of fleets){
      const ref=expected(input);
      unavailable+=ref.unknown.length;
      decisions[ref.decision]++;
    }
    if(m>=4)assert.ok(expected(batch(m,'edge')).evidence.some(e=>e.jumpBp===400));
  }
  assert.equal(unavailable,80);
  assert.deepEqual(decisions,{hold:9,clear:6,investigate:21});
});

for(const arm of arms)test('complete timeline including historical failures for '+arm,async()=>{
  const rows=await timeline(arm);
  assert.deepEqual(rows,receipt(arm));
  assert.equal(rows.length,42);
  assert.equal(new Set(rows.map(r=>r.views.frozen)).size,1);
  for(const row of rows){
    if(['jan','mar','jun'].includes(row.month))assert.equal(row.views.incoming,row.views.maintained);
    for(const run of Object.values(row.runs))assert.deepEqual(run.expected,row.runs[row.views.frozen].expected);
  }
  if(arm.endsWith('hugr'))assert.equal(new Set(rows.flatMap(r=>Object.values(r.runs).map(v=>v.digest))).size,1);
  const astra=arm.startsWith('astra');
  assert.equal(totals(rows,'frozen').exact,astra?8:0);
  assert.equal(totals(rows,'incoming').exact,astra?20:0);
  assert.equal(totals(rows,'maintained').exact,astra?36:0);
  assert.equal(totals(rows,'legacy','baseline').exact,astra?6:0);
});

test('cross-author and cross-interface reuse remains a separate control',async()=>{
  assert.deepEqual(await reuse(),receipt('reuse'));
});
