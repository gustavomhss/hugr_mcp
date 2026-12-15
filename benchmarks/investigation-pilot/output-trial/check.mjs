// Independent grading only. Neither the live driver nor the tools import this module.
import assert from 'node:assert/strict';
import {expected} from './criteria.mjs';

const unique=v=>[...new Set(v)].sort();
const sorted=v=>v.map(x=>JSON.stringify(x)).sort();
export const batchFor=mode=>['author','clean'].includes(mode)?'base':mode;
export const pages=(events,tool)=>events.filter(c=>c.name===tool&&c.data?.findings);
export const rows=stream=>stream.flatMap(p=>p.data.findings.rows);

export function checkStream(stream,total,size,reportId,partial=false){
  let cursor,offset=0;
  for(const page of stream){
    const f=page.data.findings;
    assert.equal(page.args.reportId,reportId);
    assert.equal(f.reportId,reportId);
    assert.equal(page.args.cursor,cursor);
    assert.equal(f.total,partial?null:total);
    assert.equal(f.complete,!partial);
    assert.equal(f.returned,Math.min(size,total-offset));
    assert.equal(f.rows.length,f.returned);
    offset+=f.returned;
    cursor=f.next;
  }
  assert.equal(offset,total);
  if(total)assert.equal(cursor,null);
}

export function checkRows(id,mode,records){
  const w=expected[id][batchFor(mode)];
  const names=Object.keys(expected[id].fields);
  const actual=records.map(r=>names.map(k=>r[k]));
  let wanted;
  if(id==='claims'){
    wanted=[];
    for(const [key,[disputes,errors,amount]] of Object.entries(w.items)){
      for(let d=1;d<=disputes;d++)for(let e=1;e<=errors;e++)
        wanted.push([key,key+'D'+d,key+'A',key+'E'+e,amount]);
    }
    assert.equal(unique(records.map(r=>r.contestacao)).length,w.disputes);
    assert.equal(unique(records.map(r=>r.erro)).length,w.errors);
    const amounts=new Map(records.map(r=>[r.compra,r.excesso]));
    assert.equal([...amounts.values()].reduce((a,b)=>a+b,0),w.sum);
  }else{
    wanted=Object.entries(w.items).map(([name,values])=>[name,...values]);
    assert.equal(records.reduce((n,r)=>n+(id==='builds'?r.crescimento:-r.diferenca),0),w.sum);
  }
  assert.deepEqual(sorted(actual),sorted(wanted));
}

export function checkAudit(id,mode,events,s){
  const records=rows(pages(events,'smart_query_audit'));
  const label=id==='surplus'?'fila':'etapa';
  const w=expected[id][batchFor(mode)];
  const named=records.filter(r=>r.identity?.[label]!==undefined);
  const keys=state=>unique(named.filter(r=>r.state===state).map(r=>r.identity[label]));
  assert.deepEqual(keys('included'),Object.keys(w.items).sort());
  assert.deepEqual(keys('indeterminate'),id==='builds'?w.unknown:mode==='zero'?[]:expected.surplus.unresolved);
  if(id==='builds')assert.deepEqual(keys('excluded'),w.excluded);
  else assert.equal(keys('excluded').length,w.excluded);
  for(const source of s.sources){
    const sourceRecords=records.filter(r=>r.as===source.as);
    assert.equal(unique(sourceRecords.map(r=>r.index)).length,source.examined);
    for(const [k,n] of Object.entries(source.classification)){
      assert.equal(sourceRecords.filter(r=>r.state===k).length,n);
    }
    for(const row of rows(pages(events,'smart_query_page')))
      assert.ok(sourceRecords.some(r=>r.index===row.trace[source.as]&&r.state==='included'));
  }
}

export function contract(id,mode,events,plan){
  const c=expected[id],w=c[batchFor(mode)];
  const summaries=pages(events,'smart_query_saved');
  assert.equal(summaries.length,1);
  const [{args,data:{findings:s}}]=summaries;
  assert.equal(s.digest,plan.digest);
  const {output,inputs}=plan.intent;
  assert.deepEqual(output.fields,c.fields);
  assert.equal(output.pageSize,c.pageSize);
  if(id==='claims'){
    assert.equal(output.maxRows,c.maxRows);
    assert.deepEqual(plan.intent.join,{mode:'many_to_many',maxRows:12});
  }else{
    assert.equal(output.coverage,'verified');
    assert.equal(output.auditKeys,true);
  }
  if(id==='surplus'){
    const [k]=Object.keys(inputs);
    const {type,min,max}=inputs[k];
    assert.deepEqual([type,min,max],['integer',0,600]);
    assert.deepEqual(args,{[k]:w.floor});
  }
  return s;
}

export function evidence(id,mode,events,plan){
  const c=expected[id],w=c[batchFor(mode)];
  const s=contract(id,mode,events,plan);
  const data=pages(events,'smart_query_page'),audit=pages(events,'smart_query_audit');
  if(w.reason){
    assert.equal(s.status,'inconclusive');
    assert.equal(s.matchedRows,null);
    assert.ok(s.gaps.some(gap=>gap.endsWith(w.reason)),JSON.stringify(s.gaps));
    assert.equal(data.length+audit.length,0);
    return;
  }
  const partial=id!=='claims'&&mode!=='zero';
  assert.equal(s.status,partial?'partial':'evaluated');
  if(partial){
    assert.equal(s.matchedRows,null);
    assert.ok(s.gaps.some(gap=>gap.endsWith('.unknown_filter')));
  }else assert.deepEqual(s.gaps,[]);  const count=partial?s.verifiedRows:s.matchedRows;
  checkStream(data,count,c.pageSize,s.reportId,partial);
  checkRows(id,mode,rows(data));
  if(id!=='claims'){
    assert.equal(s.auditRows,id==='builds'?24:20);
    checkStream(audit,s.auditRows,c.pageSize,s.reportId);
    checkAudit(id,mode,events,s);
  }
}

// Count eligible pairs directly from raw fixture records, independently of
// the compiler. The capped MCP summary intentionally omits the exact count.
export function countPairs(fixture){
  const sources=fixture.host.sources;
  const input=id=>sources.find(s=>s.id===id).options;
  const d=input('stripe/transaction_dispute_evidence_chain');
  const p=input('stripe/price_migration_verifier');
  const r=input('sentry/replay_evidence_harvest');
  const valid=({requested,returned})=>requested===returned;
  assert.equal(r.index.example,r.example);
  let n=0;
  for(const {transaction:key} of d.disputes){
    const tx=d.transactions.find(t=>t.requested===key&&valid(t));
    if(!tx||!d.authorizations.some(a=>a.requested===tx.authorization&&valid(a)))continue;
    const [first]=p.lines.filter(l=>l.item===key&&l.type==='regular'&&l.at>p.changeAt).sort((a,b)=>a.at-b.at);
    if(first?.price!=='new'||first.subtotalMinor-120<=35||!r.index.rows.includes(key))continue;
    n+=r.links.rows.filter(l=>l.issue===key&&r.errors.rows.includes(l.error)).length;
  }
  return n;
}
