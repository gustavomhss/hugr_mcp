// Score witnesses against the original case definitions. Does not generate queries.
import assert from 'node:assert/strict';
import {expected} from './criteria.mjs';

export const calls=r=>r.turns.flatMap(t=>t.calls);
const sorted=rows=>rows.toSorted((a,b)=>JSON.stringify(a).localeCompare(JSON.stringify(b)));

export function verifyReport(id,mode,saved,events,exploratory=false) {
  const c=expected[id],want=c[mode==='shift'?'shift':'base'];
  const {from,select,limit,inputs}=saved.intent;
  assert.deepEqual([...new Set(from.map(step=>step.source))].sort(),[...c.sources].sort());
  const summaries=events.filter(s=>s.name==='smart_query_saved'&&s.data?.findings);
  assert.ok(summaries.length);
  const {findings:summary,pagination}=summaries.at(-1).data;
  assert.equal(summary.digest,saved.digest);
  assert.equal(summary.providerReads,0);
  const pages=events.filter(s=>s.name==='smart_query_page'&&s.data?.findings);
  if(mode==='partial') {
    assert.equal(summary.status,'inconclusive');
    assert.equal(summary.matchedRows,null);
    assert.ok(summary.gaps.length);
    assert.equal(pagination.action,'stop');
    assert.equal(pages.length,0);
    return;
  }
  assert.equal(summary.status,'evaluated');
  assert.equal(pagination.action,'first');
  assert.ok(pages.length);
  const rows=pages.flatMap(s=>s.data.findings.rows);
  assert.equal(summary.matchedRows,rows.length);
  assert.equal(pages.at(-1).data.pagination.action,'stop');
  assert.equal(pages.at(-1).data.findings.next,null);
  for(const [i,page] of pages.entries()){
    assert.equal(page.args.cursor,i?pages[i-1].data.findings.next:undefined);
    assert.equal(page.args.reportId,summary.reportId);
    assert.equal(page.data.findings.total,rows.length);
  }
  if(want.floor!==undefined) {
    assert.equal(limit,2);
    const [[name,def]]=Object.entries(inputs);
    assert.deepEqual([def.type,def.min,def.max],['integer',0,id==='claims'?500:3600]);
    assert.equal(summaries.at(-1).args[name],want.floor);
  }
  function read(row,...options) {
    for(const [index,field] of options) {
      const step=from.find(s=>s.source===c.sources[index]);
      const column=Object.keys(select).find(k=>select[k]===step.as+'.'+field);
      if(column) return row[column];
    }
    assert.fail('Projection missing '+JSON.stringify(options));
  }
  if(id==='claims') {
    const actual=rows.map(r=>[
      read(r,[1,'verified[].dispute']),read(r,[1,'verified[].transaction'],[0,'items[].item']),
      read(r,[1,'verified[].authorization']),read(r,[0,'items[].expectedMinor']),
      read(r,[0,'items[].differenceMinor']),read(r,[2,'firstDifferenceAt'])]);
    const wanted=Object.entries(want.items).flatMap(([item,[amount,excess,count]])=>
      Array.from({length:count},(_,i)=>['D'+item+(i+1),item,'A'+item,amount,excess,c.divergence]));
    assert.deepEqual(sorted(actual),sorted(wanted));
    assert.equal([...new Map(actual.map(a=>[a[1],a[4]])).values()].reduce((a,b)=>a+b),want.distinctExcess);
  }
  if(id==='conflicts') {
    const actual=rows.map(r=>[read(r,[0,'pending[].a'],[1,'incidents[].incident']),read(r,[0,'pending[].b']),
      read(r,[0,'pending[].ageSeconds']),read(r,[1,'incidents[].rule']),read(r,[1,'incidents[].returnedRule'])]);
    assert.deepEqual(sorted(actual),sorted(want.pairs.map(([a,b,age])=>[a,b,age,'R'+a,'W'+a])));
    assert.equal(new Set(actual.map(v=>v[3])).size,want.distinctRules);
  }
  if(id==='drill') {
    const actual=rows.map(r=>[read(r,[0,'comparison[].step'],[1,'rows[].stage'],[2,'rows[].key']),
      read(r,[1,'rows[].seconds']),read(r,[1,'rows[].medianSeconds']),read(r,[1,'rows[].deltaSeconds'])]);
    assert.deepEqual(sorted(actual),sorted(Object.entries(exploratory?c.exploratory:want)
      .map(([name,delta])=>[name,c.median+delta,c.median,delta])));
  }
  if(id==='pressure') {
    assert.equal(rows.length,1);
    const [r]=rows;
    for(const [i,values] of [want.sales,c.deployments,c.latency,c.share].entries()) {
      assert.equal(summary.sources.find(s=>s.source===c.sources[i]).provider,want.providers[i]);
      assert.equal(read(r,[i,'provider']),want.providers[i]);
      for(const [j,period] of ['before','after'].entries()) {
        assert.equal(read(r,[i,period],...i===1?[[i,period+'Count']]:[]),values[j]);
        if(i>=2) assert.equal(read(r,[i,period+'Count']),c.denominators[j]);
      }
    }
    const any=field=>read(r,...c.sources.map((_,i)=>[i,field]));
    assert.equal(any('route'),'checkout');
    assert.equal(any('environment'),'production');
    assert.deepEqual(['start','split','end'].map(any),c.window);
    assert.equal(want.sales[0]/c.denominators[0]/100,c.beforeMean);
    assert.equal(want.sales[1]/c.denominators[1]/100,want.afterMean);
    assert.equal(want.afterMean<48,want.activate);
  }
}
