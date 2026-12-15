import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {parseDeclaration} from './declaration.mjs';
import {compileProjection} from '../planner/compose.mjs';
import {savedWorkspace} from './discovery.mjs';

const read=n=>readFileSync(new URL(n,import.meta.url),'utf8');
const host=JSON.parse(read('../../../examples/build-growth.json'));
function plan(threshold=0) {
  const declaration=parseDeclaration(read('../planner/examples/compose-build.yaml'));
  declaration.from[0].where[0].value=threshold;
  return compileProjection(declaration).saved;
}
const call=async(w,name,args={},signal)=>(await w.tools.get(name).invoke(args,signal)).structuredContent;
const run=(p,value=0)=>({digest:p.digest,expect:[
  {metric:'cache.stageChange',op:'gt',value},{metric:'assets.netChange',op:'eq',value:0}]});

test('column + source search is deterministic, paginated, immutable and side effect free',async()=>{
  let clocks=0;
  const items=Array.from({length:12},(_,i)=>plan(i));
  const w=savedWorkspace({host,reads:0,deps:{clock(){clocks++;}}},[...items,items[3]]);
  try{
    assert.deepEqual([...w.tools.keys()],['find_saved','run_saved','next_saved']);
    const pick=run(items[0]);
    items[0].intent.limit++;
    const result=[];
    for(const offset of [0,5,10]){
      const part=await call(w,'find_saved',{column:'stage',source:'vercel/build_cache_health',offset});
      assert.equal(part.total,12);
      assert.equal(part.nextOffset,offset===10?null:offset+5);
      assert.doesNotMatch(JSON.stringify(part),/store|options|bindings|connection|v1"/);
      result.push(...part.queries.map(q=>q.digest));
    }
    assert.deepEqual(result,items.map(p=>p.digest).sort());
    assert.ok(result.includes(pick.digest));
    assert.ok((await call(w,'find_saved',{column:'not_a_column'})).error);
    assert.equal(clocks,0);
    assert.throws(()=>savedWorkspace({host,reads:0},items));
  }finally{w.close();}
});

test('invalid inputs and unseen digests cannot open. Concurrent run, retries and extra pages cannot reread',async()=>{
  const p=plan(),w=savedWorkspace({host,reads:0},[p]);
  const args=run(p);
  try{
    assert.equal((await call(w,'run_saved',args)).error,'find_first');
    await call(w,'find_saved');
    assert.equal((await call(w,'run_saved',{...args,inputs:{extra:true}})).error,'invalid_inputs');
    assert.equal(w.selected,undefined);
    const [r,other]=await Promise.all([call(w,'run_saved',args),call(w,'run_saved',args)]);
    assert.equal(other.error,'busy');
    assert.equal(r.summary.digest,p.digest);
    assert.equal(r.summary.providerReads,0);
    assert.equal(r.summary.matchedRows,1);
    assert.equal(r.pages[0].rows.length,1);
    assert.deepEqual(r.remaining,{});
    assert.equal((await call(w,'run_saved',args)).error,'already_run');
    assert.equal((await call(w,'next_saved',{stream:'rows',part:1})).error,'invalid_part');
  }finally{w.close();}
  assert.equal((await call(w,'run_saved',args)).error,'session_closed');
});

test('operator constraints and independently stated intent still lock a failed first choice',async()=>{
  const a=plan(),b=plan(1);
  for(const config of [{},{expectedComparisons:run(b,1).expect},{expectedOutput:{pageSize:1}}]){
    const w=savedWorkspace({host,reads:0,...config},[a,b]);
    try{
      await call(w,'find_saved');
      const r=await call(w,'run_saved',run(a,Object.keys(config).length?0:1));
      assert.equal(r.error,'unavailable_plan');
      assert.equal(r.terminal,true);
      assert.equal(w.selected,undefined);
      assert.deepEqual(await call(w,'run_saved',run(b,1)),r);
    }finally{w.close();}
  }
});
