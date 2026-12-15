import {test} from 'node:test';
import assert from 'node:assert/strict';
import {project} from './projection.mjs';

const condition={field:'rows[].amount',op:'gt',value:0};
function evaluate(left,right,{cap=100,unique=false,strict=false,guard=false,complete=true}={}){
  const steps=['a','b'].map(as=>({as,source:as,rows:'rows',where:[condition],on:['rows[].id'],
    ...guard?{require:[{field:'active',op:'eq',value:true}]}:{}}));
  const projection=steps.map(({as})=>({as,name:as,path:'rows[].amount',type:'number'}));
  const intent={...strict?{}:{output:{coverage:'verified'}},...unique?{}:{join:{mode:'many_to_many',maxRows:cap}}};
  const results=[left,right].map(rows=>({answer:{complete,rows:rows.map(([id,amount])=>({id,amount}))}}));
  return project({steps,projection,saved:{intent}},results,0);
}
const matches={fields:['a','b','trace'],limit:100};
const audit={fields:['as','index','state','reason','field'],limit:100};

test('compare every three-valued assignment for a repeated key and a second independent key to exhaustive joins',()=>{
  for(let scenario=0;scenario<729;scenario++){
    const value=i=>[null,0,i+1][Math.floor(scenario/3**i)%3];
    const a=[['K',value(0)],['K',value(1)],['L',value(2)]];
    const b=[['K',value(3)],['L',value(4)],['L',value(5)]];
    const expected=[],possible=[];
    for(const [i,[key,x]] of a.entries())for(const [j,[id,y]] of b.entries()){
      if(key!==id||x===0||y===0)continue;
      possible.push({a:i,b:j});
      if(x!==null&&y!==null)expected.push({a:x,b:y,trace:{a:i,b:j}});
    }
    const r=evaluate(a,b),partial=possible.length>expected.length;
    const page=r.readPage(matches);
    assert.deepEqual(page.rows,expected);
    assert.equal(r.summary.status,partial?'partial':'evaluated');
    assert.equal(r.summary.verifiedRows,expected.length);
    assert.equal(r.summary.matchedRows,partial?null:expected.length);
    assert.equal(page.complete,!partial);
    assert.equal(page.total,r.summary.matchedRows);
    const records=r.readAudit(audit).rows;
    assert.equal(records.length,6);
    for(const {as,index,state} of records){
      const included=expected.some(x=>x.trace[as]===index);
      const unknown=possible.some(x=>x[as]===index);
      assert.equal(state,included?'included':unknown?'indeterminate':'excluded');
    }
    r.close();
    assert.throws(()=>r.readAudit(audit),/closed/);
  }
});

test('missing keys, ambiguous lookup, incomplete answers, failed guards and expansion overflow remain blocking',()=>{
  const a=[['K',1],['K',null]],b=[['K',2],['K',null]];
  for(const [left,right,options,reason] of [
    [a,b,{guard:true},'a.guard_failed'],[a,b,{complete:false},'b.incomplete'],
    [a,b,{unique:true},'b.ambiguous_key'],[a,[...b,['K',5]],{cap:1},'join.max_rows'],
    [a,[...b,[null,3]],{},'b.missing_key'],[a,b,{strict:true},'a.unknown_filter'],
  ]){
    const r=evaluate(left,right,options);
    assert.equal(r.summary.status,'inconclusive');
    assert.ok(r.summary.gaps.includes(reason));
    assert.equal(r.summary.verifiedRows,undefined);
    assert.equal(r.readAudit,undefined);
    assert.deepEqual(r.readPage(matches).rows,[]);
    r.close();
  }
});
