import assert from 'node:assert/strict';
import {criteria} from './criteria.mjs';

const sorted=rows=>rows.toSorted((a,b)=>JSON.stringify(a).localeCompare(JSON.stringify(b)));
export function witnesses(id,mode,saved,receipt) {
  const c=criteria[id],want=mode==='shift'?c.shift:c.base;
  const calls=receipt.turns.flatMap(t=>t.calls);
  const reads=calls.filter(x=>x.name==='smart_query_saved'&&x.data?.findings);
  const pages=calls.filter(x=>x.name==='smart_query_page'&&x.data?.findings);
  const rows=pages.flatMap(x=>x.data.findings.rows);
  const {from,select,join,limit,inputs}=saved.intent;
  assert.deepEqual([...new Set(from.map(s=>s.source))].sort(),[...c.sources].sort());
  assert.ok(reads.length);
  const summary=reads.at(-1).data.findings;
  assert.equal(summary.digest,saved.digest);
  assert.equal(summary.providerReads,0);
  if(id==='pulse') {
    assert.deepEqual(c.sources.map(s=>summary.sources.find(r=>r.source===s).provider),want.providers);
    if(from.some(s=>s.require?.some(g=>g.field==='synthetic'&&g.value===false))) {
      assert.equal(summary.status,'inconclusive');
      assert.equal(summary.matchedRows,null);
      assert.deepEqual(summary.gaps.toSorted(),from.map(s=>s.as+'.guard_failed').sort());
      assert.equal(rows.length,0);
      return 'synthetic_guard';
    }
  }
  if(id==='migration'&&from.some(s=>s.require?.some(g=>g.field==='currency'&&g.value==='USD'))) {
    assert.equal(summary.status,'inconclusive');
    assert.equal(summary.matchedRows,null);
    assert.deepEqual(summary.gaps,[from.find(s=>s.source===c.sources[0]).as+'.guard_failed']);
    assert.equal(rows.length,0);
    return 'currency_guard';
  }
  assert.equal(summary.status,'evaluated');
  assert.equal(summary.matchedRows,rows.length);
  assert.equal(pages.at(-1).data.findings.next,null);
  const get=(row,source,field,predicate=()=>true)=>{
    const step=from.find(s=>s.source===c.sources[source]&&predicate(s));
    const name=Object.keys(select).find(k=>select[k]===step.as+'.'+field);
    assert.ok(name,field);
    return row[name];
  };
  if(want.floor!==undefined) {
    const [[key,def]]=Object.entries(inputs);
    assert.deepEqual([def.type,def.min,def.max],['integer',0,id==='offsets'?500:600]);
    assert.deepEqual(reads[0].args,{[key]:want.floor});
  }
  if(id==='offsets') {
    assert.deepEqual(join,{mode:'many_to_many',maxRows:80});
    assert.equal(limit,2);
    const pairs=rows.map(r=>{
      const file=(op,field)=>get(r,0,'rows[].'+field,s=>s.where.some(w=>w.field==='rows[].delta'&&w.op===op));
      return [file('gt','key'),file('lt','key'),file('gt','delta'),file('lt','delta'),get(r,1,'rows[].deltaSeconds')];
    });
    assert.deepEqual(sorted(pairs),sorted(want.pairs));
    const files=new Map(pairs.flatMap(([a,b,x,y])=>[[a,x],[b,y]]));
    assert.equal([...files.values()].reduce((a,b)=>a+b),want.total);
  } else if(id==='shiftlog') {
    const transfers=rows.map(r=>['transfer','responseSeconds','lateSeconds'].map(k=>get(r,0,'transfers[].'+k)));
    assert.deepEqual(sorted(transfers),sorted(want.transfers));
    assert.equal(transfers.reduce((n,t)=>n+t[2],0),want.total);
    for(const r of rows) {
      assert.deepEqual([get(r,1,'growth'),get(r,1,'ledger.discarded'),get(r,1,'shortfall')],
        [c.growth,c.discarded,c.shortfall]);
      assert.equal(get(r,2,'validTimelines'),c.timelines);
      assert.equal(get(r,2,'dominant'),want.dominant);
    }
  } else if(id==='migration') {
    const items=rows.map(r=>[get(r,0,'items[].item'),get(r,0,'items[].expectedMinor'),
      get(r,0,'items[].differenceMinor'),get(r,1,'rows[].state'),get(r,2,'rows[].delta')]);
    assert.deepEqual(sorted(items),sorted(want.items));
    assert.equal(-items.reduce((n,i)=>n+i[2],0),want.total);
  } else if(id==='pulse') {
    assert.equal(rows.length,1);
    const [r]=rows;
    for(const [i,pair] of [want.sales,c.deployments,c.latency,c.failures].entries()) {
      assert.equal(get(r,i,'provider'),want.providers[i]);
      for(const [j,period] of ['before','after'].entries()) {
        const field=i===1&&!Object.values(select).includes(from.find(s=>s.source===c.sources[i]).as+'.'+period)?period+'Count':period;
        assert.equal(get(r,i,field),pair[j]);
        if(i>=2) assert.equal(get(r,i,period+'Count'),c.sampleCounts[j]);
      }
    }
    assert.deepEqual(['start','split','end'].map(k=>get(r,0,k)),c.window);
    assert.equal(get(r,0,'environment'),'production');
    assert.equal(get(r,0,'route'),'checkout');
    assert.equal(want.sales[1]*4<want.sales[0]*3,want.hold);
  }
  return 'evaluated';
}
