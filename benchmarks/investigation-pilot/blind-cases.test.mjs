// Scripted positive and negative controls. Never include these declarations
// in authoring messages, discovery or validation feedback.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { cases, check } from './blind/cases.mjs';
const require=createRequire(new URL('../../packages/runtime/package.json',import.meta.url));
await import(require.resolve('tsx'));
const {preparePilot,findCapabilities}=await import('../../packages/runtime/providers/pilot/host/registry.mjs');

const byProject=['projects[].project'];
const cost='supabase/fleet_cost_audit';
const predicate=(field,op,value)=>({field,op,value});
const controls={
  handover:{
    question:'investigate_incident_blast_radius',operation:'correlate',by:'application',
    use:['service_impact','deployment_outcome','release_exposure','payment_outcome'],
    outcome:'any',groupBy:'team',sequence:[
      {from:'incidents',event:'opened'},
      {from:'deployments',outcome:'succeeded',withinSeconds:60},
      {from:'traffic',result:'error',withinSeconds:20},
      {from:'payments',state:'failed',withinSeconds:15},
      {from:'payments',state:'captured',withinSeconds:45},
      {from:'traffic',result:'ok',withinSeconds:30},
    ],
    output:{view:'rows',fields:['ref','team','trace'],limit:1},
  },
  settlement:{
    question:'investigate_payment_failure',operation:'correlate',by:'order',
    use:['payment_outcome','release_exposure'],outcome:'unresolved',groupBy:'route',sequence:[
      {from:'requests',revision:'baseline'},
      {from:'attempts',state:'failed',withinSeconds:11},
      {from:'attempts',state:'pending',withinSeconds:19},
      {from:'attempts',state:'captured',withinSeconds:30},
    ],
    output:{view:'rows',fields:['ref','route','revision','amountMinor','currency','trace'],limit:1},
  },
  capacity:{
    operation:'compose',inputs:{growthFloor:{type:'integer',min:0,max:10000}},
    from:[
      {as:'m',source:'sentry/pre_deploy_baseline_snapshot',on:byProject,
        require:[predicate('exactTotal','gt',-1)],where:[predicate('projects[].comparison','eq','above')]},
      {as:'p',source:cost,on:byProject,
        require:[predicate('decision','eq','compared'),predicate('currency','eq','USD')],
        where:[predicate('projects[].deltaMinor','gt',{input:'growthFloor'}),predicate('projects[].overMinor','gt',0)]},
      {as:'c',source:cost,on:['categories[].project'],
        where:[predicate('categories[].category','eq','compute'),predicate('categories[].deltaMinor','lt',0)]},
    ],
    select:{alias:'m.projects[].project',n:'m.projects[].count',over:'p.projects[].overMinor',
      delta:'p.projects[].deltaMinor',item:'c.categories[].category',change:'c.categories[].deltaMinor'},
    limit:1,
  },
};

async function exercise(c,variant,query) {
  const {host,reads,deps,args}=c.fixture(variant);
  const candidate=preparePilot(host,query,reads,deps);
  assert.ok(candidate.plan.ready,JSON.stringify(candidate.plan));
  const saved=candidate.save();
  const {tools,close}=preparePilot(host,saved,reads,deps).open();
  async function call(name,input) {
    const response=await tools.get(name).invoke(input,new AbortController().signal);
    assert.ok(!response.isError,JSON.stringify(response.content));
    return response.structuredContent.findings;
  }
  try {
    const summary=await call('smart_query_saved',args);
    const rows=[];
    let cursor;
    do {
      const page=await call('smart_query_page',{
        ...(summary.reportId?{reportId:summary.reportId}:{}),...(cursor?{cursor}:{})});
      assert.equal(page.returned,page.rows.length);
      assert.ok(page.returned<=1);
      rows.push(...page.rows);
      cursor=page.next;
    } while (cursor);
    return {summary,rows,saved,pass:check(c.id,variant,summary,rows,saved)};
  } finally { close(); }
}

for (const c of cases) test(c.id+' supports discovery, exact multi-page evidence and saved reuse on hidden variants',async()=>{
  const discovery=findCapabilities(c.fixture().host,c.question);
  if (c.operation==='compose') assert.equal(discovery.diagnostics.length,2);
  else assert.equal(discovery.correlation?.by,controls[c.id].by);
  const published=JSON.stringify([c.question,discovery]);
  for (const ref of c.expected().refs) assert.ok(!published.includes(ref));
  assert.throws(()=>c.expected('unknown'));
  let frozen;
  for (const variant of c.variants) {
    const {summary,rows,saved,pass}=await exercise(c,variant,frozen??controls[c.id]);
    assert.ok(pass,JSON.stringify({variant,summary,rows}));
    frozen??=saved;
    assert.deepEqual(saved,frozen);
    if (variant==='base') {
      assert.ok(rows.length>1);
      assert.equal(check(c.id,variant,summary,rows.slice(0,1),saved),false);
      const altered=structuredClone(rows);
      altered.at(-1).trace=null;
      assert.equal(check(c.id,variant,summary,altered,saved),false);
    }
    if (variant==='gap') {
      assert.deepEqual(c.expected(variant),{decision:'withhold',count:null,refs:null,value:null});
      assert.equal(check(c.id,variant,{...summary,gaps:[]},rows,saved),false);
    }
    if (variant==='quiet') assert.deepEqual(c.expected(variant),{decision:'clear',count:0,refs:[],value:0});
  }
});

test('near misses are observable even when the author would guess the correct answer',async()=>{
  for (const c of cases) {
    const query=structuredClone(controls[c.id]);
    if (c.id==='handover') query.sequence.at(-1).withinSeconds++;
    if (c.id==='settlement') query.outcome='any';
    if (c.id==='capacity') query.from[2].where.shift();
    const result=await exercise(c,'base',query);
    assert.ok(result.rows.length>c.expected().count);
    assert.equal(result.pass,false);
  }
});

test('a missing global prerequisite can pass the first run and fail on reuse',async()=>{
  const c=cases.find(c=>c.id==='capacity');
  const query=structuredClone(controls.capacity);
  delete query.from[0].require;
  query.from[0].where.push(predicate('projects[].basis','eq','exact'));
  const result=await exercise(c,'base',query);
  assert.equal(result.pass,true);
  assert.equal((await exercise(c,'gap',result.saved)).pass,false);
});
