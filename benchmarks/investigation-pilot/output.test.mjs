import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {readFileSync} from 'node:fs';

const runtime=createRequire(new URL('../../packages/runtime/package.json',import.meta.url));
await import(runtime.resolve('tsx'));
const {discovery,savedLibrary}=await import('../../packages/runtime/providers/pilot/host/discovery.mjs');
const {preparePilot}=await import('../../packages/runtime/providers/pilot/host/registry.mjs');
const {pool}=await import('./boundary/pool.mjs');
const {withTools}=await import('./autonomous/session.mjs');
const {calls}=await import('./retest/check.mjs');
const original=(id,i=0)=>{
  const r=JSON.parse(readFileSync(new URL('./boundary/receipts/'+id+'-author.json',import.meta.url),'utf8'));
  return calls(r).filter(c=>c.data?.saved)[i].args.declaration;
};
const author=(f,fn)=>withTools(discovery(new Map([['workspace',f]])),fn,{current:true});
const run=(f,saved,fn)=>withTools(savedLibrary(f,[saved]),async api=>{
  const open=await api.call('open_saved',{digest:saved.digest});
  assert.ok(open.opened);
  await fn(api);
},{current:true});
const save=(call,declaration)=>call('save_query',{scope:'workspace',declaration});

async function pages(call,tool,reportId,size) {
  const results=[];
  let cursor;
  do {
    const data=await call(tool,{...reportId?{reportId}:{},...cursor?{cursor}:{}});
    assert.ok(data.findings,JSON.stringify(data));
    assert.ok(data.findings.returned<=size);
    results.push(data);
    assert.ok(results.length<50);
    cursor=data.findings.next;
  }while(cursor);
  return results;
}
const rows=pages=>pages.flatMap(p=>p.findings.rows);

test('the original 32-row declaration is rejected for two-row pages, including on revision and reopen',async()=>{
  const q=original('offsets'),f=pool();
  const old=preparePilot(f.host,q,0,f.deps).save();
  f.expectedOutput={pageSize:2,maxRows:32,fields:{
    expectedMinor:'number',excessItem:'string',shortageItem:'string',excessDifferenceMinor:'number',
    shortageDifferenceMinor:'number',firstDifferenceAt:'number',
  }};
  let saved;
  await author(f,async({call,author})=>{
    assert.equal((await save(call,q)).error,'output_page_size');
    assert.equal(author.accepted,undefined);
    delete q.limit;
    assert.equal((await save(call,{...q,join:{...q.join,maxRows:2}})).error,'output_expansion');
    assert.equal((await save(call,{...q,select:{...q.select,expectedMinor:'excess.items[].item'}})).error,'output_fields');
    assert.equal((await save(call,{...q,select:{...q.select,extra:'excess.items[].item'}})).error,'output_fields');
    assert.equal(author.accepted,undefined);
    const {digest}=await save(call,q);
    saved=author.accepted.saved;
    assert.equal(saved.intent.limit,2);
    assert.deepEqual(saved.intent.output,f.expectedOutput);
    assert.equal(saved.intent.join.maxRows,32);
    const attempted=await call('revise_query',{digest,declaration:{...q,limit:32}});
    assert.equal(attempted.error,'output_page_size');
    assert.equal((await call('revise_query',{digest,declaration:{...q,output:{pageSize:32}}})).error,'output_contract_changed');
    assert.equal(author.accepted.saved.digest,digest);
  });
  await withTools(savedLibrary(f,[old,saved]),async({call})=>{
    const r=await call('open_saved',{digest:old.digest});
    assert.equal(r.terminal,true);
    assert.deepEqual(r.issues,[{reason:'output_contract_changed'}]);
  },{current:true});
  for(const [batch,floor,sizes,net] of [['base',30,[2,2,1],20],['shift',45,[2,2],49]]){
    await run({...pool(batch),expectedOutput:f.expectedOutput},saved,async({call})=>{
      const r=await call('smart_query_saved',{excessFloorMinor:floor});
      const result=await pages(call,'smart_query_page',r.findings.reportId,2);
      assert.deepEqual(result.map(p=>p.findings.returned),sizes);
      assert.equal(result.at(-1).pagination.completion,'answer');
      const contributions=new Map();
      for(const row of rows(result)){
        contributions.set(row.excessItem,row.excessDifferenceMinor);
        contributions.set(row.shortageItem,row.shortageDifferenceMinor);
      }
      assert.equal([...contributions.values()].reduce((a,b)=>a+b),net);
    });
  }
});

test('original queue evidence, unknown rows, exclusions and partner dependencies survive fresh reuse',async()=>{
  for(const [version,batch,names,total] of [
    [0,'base',['basil','clove','dill','mint','thyme'],35],
    [1,'base',['basil','clove','thyme'],22],[1,'shift',['basil','clove','mint'],21],
  ]){
    const q=original('handoff',version),f=pool(batch);
    const strict=preparePilot(f.host,q,0,f.deps).save();
    await run(f,strict,async({call,tools})=>{
      assert.equal((await call('smart_query_saved',{})).pagination.completion,'abstain');
      assert.ok(!tools.some(t=>t.function.name==='smart_query_audit'));
    });
    delete q.limit;
    q.output={pageSize:2,coverage:'verified',auditKeys:true};
    const saved=preparePilot(f.host,q,0,f.deps).save();
    await run(f,saved,async({call})=>{
      const {findings:s,pagination}=await call('smart_query_saved',{});
      assert.equal(s.status,'partial');
      assert.equal(s.matchedRows,null);
      assert.equal(s.verifiedRows,names.length);
      assert.equal(s.auditRows,22);
      assert.equal(s.providerReads,0);
      assert.equal(pagination.completion,'continue');
      const result=await pages(call,'smart_query_page',undefined,2);
      assert.ok(result.every(p=>!p.findings.complete&&p.findings.total===null));
      assert.equal(result.at(-1).pagination.completion,'partial');
      assert.deepEqual(rows(result).map(r=>r.id).sort(),names);
      assert.equal(rows(result).reduce((n,r)=>n+r.boundaryDifference,0),total);
      const audit=rows(await pages(call,'smart_query_audit',undefined,2));
      assert.equal(audit.length,s.auditRows);
      for(const {as,classification,examined} of s.sources){
        assert.deepEqual(classification,{included:names.length,excluded:examined-names.length-2,indeterminate:2});
        const records=audit.filter(a=>a.as===as);
        assert.equal(new Set(records.map(a=>a.index)).size,examined);
        for(const [state,n] of Object.entries(classification))
          assert.equal(records.filter(r=>r.state===state).length,n);
        for(const row of rows(result))
          assert.ok(records.some(r=>r.index===row.trace[as]&&r.state==='included'));
      }
      const uncertain=audit.filter(r=>r.state==='indeterminate');
      const ids=f.host.sources.find(s=>s.id==='aws-lambda/event_source_triage').options.sources.map(s=>s.id).sort();
      const indices=uncertain.filter(r=>r.as==='events').map(r=>r.index);
      assert.deepEqual(indices,[4,9]);
      assert.deepEqual(uncertain.filter(r=>r.as==='events').map(r=>r.identity),[{id:'ginger'},{id:'salt'}]);
      assert.ok(audit.filter(r=>r.as==='handoff').every(r=>r.identity===null));
      assert.deepEqual(indices.map(i=>ids[i]),['ginger','salt']);
      assert.equal(uncertain.filter(r=>r.reason==='uncertain_partner').length,2);
    });
  }
});

test('partial zero and complete zero differ, and audit cursors cannot cross streams, revisions or input changes',async()=>{
  const f=pool(),q=original('handoff',1);
  delete q.limit;
  q.inputs={floor:{type:'integer',min:0,max:600}};
  q.from[1].where.find(w=>w.field==='transfers[].lateSeconds').value={input:'floor'};
  q.output={pageSize:1,coverage:'verified'};
  await author(f,async({call,author})=>{
    const {digest}=await save(call,q);
    assert.equal(digest,author.accepted.saved.digest);
    const start=await call('smart_query_saved',{floor:90});
    const {reportId}=start.findings;
    const a=await call('smart_query_audit',{reportId});
    const p=await call('smart_query_page',{reportId});
    assert.ok(a.findings.next&&p.findings.next);
    assert.ok(!Object.hasOwn(a.findings.rows[0],'identity'));
    assert.ok((await call('smart_query_page',{reportId,cursor:a.findings.next})).error);
    assert.ok((await call('smart_query_audit',{reportId,cursor:p.findings.next})).error);
    const ambiguous=await call('smart_query_saved',{floor:150});
    assert.equal(ambiguous.findings.status,'partial');
    assert.equal(ambiguous.findings.verifiedRows,0);
    assert.equal(ambiguous.findings.matchedRows,null);
    assert.equal(ambiguous.pagination.completion,'partial');
    assert.ok((await call('smart_query_audit',{reportId,cursor:a.findings.next})).error);
    assert.ok((await call('smart_query_audit',{reportId:ambiguous.findings.reportId,cursor:a.findings.next})).error);
    const empty=await call('smart_query_saved',{floor:500});
    assert.equal(empty.findings.status,'evaluated');
    assert.equal(empty.findings.matchedRows,0);
    assert.equal(empty.pagination.completion,'answer');
    const id=empty.findings.reportId;
    const audit=await call('smart_query_audit',{reportId:id});
    const edited=structuredClone(q);
    edited.from[0].where[2].value=4;
    const revised=await call('revise_query',{digest,declaration:edited});
    assert.equal(revised.previousDigest,digest);
    assert.ok((await call('smart_query_audit',{reportId:id,cursor:audit.findings.next})).error);
  });
});
