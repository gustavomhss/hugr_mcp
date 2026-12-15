// Grade rows from the recorded tool calls against the pre-inference witnesses.
// Validate the projection rather than relying on generated column names.
import assert from 'node:assert/strict';
import {expected} from './criteria.mjs';

const sorted=rows=>rows.toSorted((a,b)=>JSON.stringify(a).localeCompare(JSON.stringify(b)));
const distinct=values=>new Set(values).size;

export function report(events,plan) {
  const summaries=events.filter(c=>c.name==='smart_query_saved'&&c.data?.findings);
  assert.equal(summaries.length,1);
  const [{args,data:{findings:summary,pagination}}]=summaries;
  assert.equal(summary.digest,plan.digest);
  assert.equal(summary.providerReads,0);
  const pages=events.filter(c=>c.name==='smart_query_page'&&c.data?.findings);
  if(summary.status==='inconclusive'){
    assert.equal(summary.matchedRows,null);
    assert.equal(pagination.completion,'abstain');
    assert.ok(summary.gaps.length>0);
    assert.equal(pages.length,0);
    return {summary};
  }
  assert.equal(summary.status,'evaluated');
  assert.equal(pagination.completion,'continue');
  const rows=pages.flatMap(p=>p.data.findings.rows);
  assert.ok(rows.length);
  assert.equal(rows.length,summary.matchedRows);
  let cursor;
  for(const [i,page] of pages.entries()){
    const {findings,pagination}=page.data;
    assert.equal(page.args.reportId,summary.reportId);
    assert.equal(page.args.cursor,cursor);
    assert.equal(findings.total,rows.length);
    assert.equal(findings.returned,Math.min(plan.intent.limit,rows.length-i*plan.intent.limit));
    assert.equal(pagination.completion,i===pages.length-1?'answer':'continue');
    cursor=findings.next;
  }
  assert.equal(cursor,null);
  const {from,select}=plan.intent;
  const read=(row,path,step)=> {
    const column=Object.keys(select).find(k=>select[k].endsWith('.'+path)&&(!step||select[k]===step.as+'.'+path));
    assert.ok(column,'missing '+path);
    return row[column];
  };
  return {summary,args,rows,read,from};
}

export function checkPairs(id,batch,plan,events){
  const {args,rows,read,from}=report(events,plan);
  const c=expected[id],want=c[batch];
  assert.deepEqual(plan.intent.join,{mode:'many_to_many',maxRows:c.maxRows});
  const inputs=Object.entries(plan.intent.inputs);
  assert.equal(inputs.length,1);
  const [[name,def]]=inputs;
  assert.deepEqual([def.type,def.min,def.max,args[name]],['integer',0,id==='offsets'?90:3600,want.floor]);
  if(id==='offsets'){
    const side=op=>from.find(s=>s.where?.some(w=>w.field==='items[].differenceMinor'&&w.op===op));
    const over=side('gt'),under=side('lt');
    assert.ok(over&&under);
    assert.equal(over.source,'stripe/price_migration_verifier');
    assert.equal(under.source,over.source);
    const amounts=new Map();
    const actual=rows.map(row=>{
      assert.equal(read(row,'firstDifferenceAt'),c.firstDifferenceAt);
      const [a,b]=[over,under].map(s=>read(row,'items[].item',s));
      amounts.set(a,read(row,'items[].differenceMinor',over));
      amounts.set(b,read(row,'items[].differenceMinor',under));
      return [a,b,read(row,'items[].expectedMinor'),amounts.get(a),amounts.get(b)];
    });
    assert.deepEqual(sorted(actual),sorted(want.pairs));
    assert.equal([...amounts.values()].reduce((a,b)=>a+b),want.net);
  } else {
    const actual=rows.map(r=>['checks[].error','pending[].a','pending[].b','pending[].ageSeconds'].map(path=>read(r,path)));
    assert.deepEqual(sorted(actual),sorted(want.rows));
    assert.deepEqual([distinct(actual.map(r=>r[0])),distinct(actual.map(r=>r[1]+'-'+r[2])),distinct(actual.map(r=>r[1]))],want.distinct);
  }
  return {pageSize:plan.intent.limit,requested:c.page,satisfied:plan.intent.limit===c.page};
}

export function checkReserve(batch,plan,events){
  const {summary,rows,read,from}=report(events,plan);
  const c=expected.reserve,want=c[batch];
  assert.equal(rows.length,1);
  const [r]=rows;
  assert.equal(read(r,'route'),c.route);
  assert.equal(read(r,'environment'),c.environment);
  assert.deepEqual(['start','split','end'].map(k=>read(r,k)),c.window);
  const sources=['commerce.posted_brl_sales.v1','release.success_report.v1','http.route_sample_p95.v1',
    'payments.terminal_failure_share.v1'];
  assert.deepEqual(from.map(s=>s.source).sort(),[...sources].sort());
  for(const [i,values] of [want.posted,c.deployments,c.p95,c.fraction].entries()){
    const step=from.find(s=>s.source===sources[i]);
    assert.equal(summary.sources.find(s=>s.source===step.source).provider,want.providers[i]);
    assert.equal(read(r,'provider',step),want.providers[i]);
    const pair=suffix=>['before','after'].map(p=>read(r,p+suffix,step));
    assert.deepEqual(pair(''),values);
    if(i>=2)assert.deepEqual(pair('Count'),c.samples);
  }
  const counts=c.fraction.map((x,i)=>x*c.samples[i]);
  assert.deepEqual(counts,c.counts);
  const additional=counts[1]-counts[0];
  const ratio=(want.posted[0]-want.posted[1])/additional;
  assert.equal(ratio,want.ratio);
  assert.equal(c.deployments[1]>0&&c.p95[1]>=4*c.p95[0]&&additional>=3&&ratio>9333,want.review);
}
