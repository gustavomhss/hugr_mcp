import assert from 'node:assert/strict';
import {plans,records,session,saved,data} from './session.mjs';
import {tasks,stress} from './cases.mjs';
import {oracle} from './oracle.mjs';
import {script} from './script.mjs';

export async function controls(dense=false){
  assert.equal(records.length,2);
  assert.equal(new Set(plans.map(p=>p.digest)).size,192);
  for(const [id,spec] of Object.entries(dense?stress:tasks)){
    const {evidence}=data(id);
    const expected=oracle(evidence,spec);
    const js=script(evidence,spec);
    if(js.withheld)assert.equal(expected.decision,'unknown');
    else{
      assert.equal(js.minor,expected.minor);
      assert.deepEqual(js.routes,expected.routes);
      assert.deepEqual(js.rows.map(r=>r.ref).sort(),expected.orders);
    }
    for(const arm of dense?['wide','saved']:['saved'])await session(arm,id,async({call})=>{
      const r=await call('find_saved',{windows:spec.windows});
      if(id==='absent'){assert.deepEqual(r,{queries:[],total:0,nextOffset:null});return;}
      assert.equal(r.total,4);
      const {digest}=saved(spec,arm==='wide'?25:1);
      assert.ok(r.queries.some(q=>q.digest===digest));
      let report=await call('run_saved',{digest});
      assert.ok(report.summary,JSON.stringify(report));
      if(expected.decision==='unknown'){
        assert.equal(report.summary.status,'inconclusive');
        assert.deepEqual(report.pages,[]);
        return;
      }
      assert.equal(report.summary.matchedOrders,expected.count);
      assert.equal(report.summary.orderValueMinor,expected.minor);
      const rows=report.pages.flatMap(p=>p.rows);
      while(report.remaining.rows){
        report=await call('next_saved',{stream:'rows',part:report.remaining.rows});
        rows.push(...report.pages.flatMap(p=>p.rows));
      }
      assert.deepEqual(rows.map(r=>r.ref).sort(),expected.orders);
    });
  }
}
