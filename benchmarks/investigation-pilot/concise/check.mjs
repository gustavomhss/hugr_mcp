import assert from 'node:assert/strict';
import {expected} from './criteria.mjs';
import {pages,rows,checkStream} from '../output-trial/check.mjs';

export const actions=r=>r.turns.flatMap(t=>t.calls);
const unique=x=>[...new Set(x)].sort();

export function verify(id,reuse,plan,events,cap=7){
  const c=expected[id],w=c[reuse?'reuse':'author'];
  const {output,inputs,join,from}=plan.intent;
  assert.equal(from.length,4);
  assert.deepEqual(output.fields,c.fields);
  const runs=pages(events,'smart_query_saved');
  assert.equal(runs.length,1);
  const [{args,data:{findings:s}}]=runs;
  assert.equal(s.digest,plan.digest);
  const data=pages(events,'smart_query_page'),audit=pages(events,'smart_query_audit');
  const records=rows(data);
  if(id==='billing'){
    assert.equal(output.pageSize,2);
    assert.equal(output.maxRows,cap);
    assert.deepEqual(join,{mode:'many_to_many',maxRows:cap});
    if(w.pairs>cap){
      assert.equal(s.status,'inconclusive');
      assert.deepEqual(s.gaps,[w.stop]);
      assert.equal(s.matchedRows,null);
      assert.equal(audit.length+data.length,0);
      return;
    }
    assert.equal(s.status,'evaluated');
    assert.equal(s.matchedRows,w.pairs);
    checkStream(data,w.pairs,2,s.reportId);
    const wanted=[];
    for(const [k,[d,e,v]] of Object.entries(w.items))
      for(let i=1;i<=d;i++)for(let j=1;j<=e;j++)wanted.push([k,k+'D'+i,k+'A',k+'E'+j,v]);
    assert.deepEqual(records.map(r=>[r.compra,r.disputa,r.autorizacao,r.erro,r.desvio]).sort(),wanted.sort());
    if(!reuse){
      assert.equal(unique(records.map(r=>r.disputa)).length,w.disputes);
      assert.equal(unique(records.map(r=>r.erro)).length,w.errors);
      const amounts=new Map(records.map(r=>[r.compra,-r.desvio]));
      assert.equal([...amounts.values()].reduce((n,x)=>n+x,0),w.cents);
    }
    return;
  }
  assert.equal(output.pageSize,12);
  assert.equal(output.coverage,'verified');
  assert.equal(output.auditKeys,true);
  assert.equal(Object.keys(inputs).length,1);
  const [[name,{type,min,max}]]=Object.entries(inputs);
  assert.deepEqual([type,min,max],['integer',0,600]);
  assert.deepEqual(args,{[name]:w.floor});
  assert.equal(s.status,'partial');
  assert.equal(s.matchedRows,null);
  assert.equal(s.verifiedRows,2);
  assert.equal(s.auditRows,48);
  checkStream(data,2,12,s.reportId,true);
  checkStream(audit,48,12,s.reportId);
  assert.deepEqual(Object.fromEntries(records.map(r=>[r.worker,[r.fronteira,r.duracao,r.bytes,r.atraso]])),w.rows);
  assert.equal(records.reduce((n,r)=>n+r.fronteira,0),w.jobs);
  assert.equal(records.reduce((n,r)=>n-r.bytes,0),w.bytes);
  const named=state=>unique(rows(audit).filter(r=>r.state===state&&r.identity?.worker).map(r=>r.identity.worker));
  assert.deepEqual(named('included'),Object.keys(w.rows).sort());
  assert.deepEqual(named('indeterminate'),w.unknown);
  assert.equal(named('excluded').length,w.excluded);
  for(const source of s.sources){
    const all=rows(audit).filter(r=>r.as===source.as);
    assert.equal(unique(all.map(r=>r.index)).length,12);
    for(const r of records)assert.ok(all.some(a=>a.state==='included'&&a.index===r.trace[source.as]));
  }
}
