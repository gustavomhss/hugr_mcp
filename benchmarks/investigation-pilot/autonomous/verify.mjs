import assert from 'node:assert/strict';
import {hash,replay} from '../blind/session.mjs';
import {connect} from './session.mjs';
import {world} from './world.mjs';
import {questions} from './questions.mjs';
import {criteria,billing,amounts} from './criteria.mjs';

// Freeze the manually reviewed prose independently of machine-checked evidence.
const reviewed={
  relapse:'b39eb0bf5a1783408974a2897ec8625c3577280c1fb3bfefd46232130960df4d',
  reserve:'f7d73541707feb5dc8c136d974688f7dd24a93114d10e468683832ee309a767b',
  headroom:'b911f7f0126c6f2becfb0b2431af08b143143d73452351decf7756ef1fac697c',
  escalation:'b08c22a4648706bebb19b6d4a4c0f05cc47ee60a48f79391641f4ad58b33fd39',
};

// Rebuild both MCP endpoints. Bind volatile handles only when the transcript
// used exactly the value issued by the preceding report or page.
export async function restore(id,receipt) {
  assert.equal(receipt.question,questions[id]);
  assert.equal(receipt.stop,'answer');
  assert.equal(hash(receipt.answer),reviewed[id]);
  return replayCalls(receipt,fn=>connect(world(),fn));
}

export async function replayCalls(receipt,session) {
  assert.equal(receipt.usage.length,receipt.turns.length);
  if(receipt.stop==='turn_limit') {
    assert.equal(receipt.turns.length,16);
    assert.equal(receipt.answer,undefined);
  } else assert.equal(receipt.stop,'answer');
  return session(async({tools,call,author})=>{
    const handles=new Map();
    for(const [i,turn] of receipt.turns.entries()) {
      assert.equal(hash(tools),turn.tools);
      const u=receipt.usage[i];
      assert.equal(u.provider,'Meta');
      assert.equal(u.cost,0);
      assert.equal(u.model,'meta/muse-ember-1.1:free');
      assert.ok(u.inputTokens>0&&u.outputTokens>0);
      assert.equal(turn.calls.length===0,receipt.stop==='answer'&&i===receipt.turns.length-1);
      for(const {name,args,data,sha256} of turn.calls) {
        const params=structuredClone(args);
        for(const key of ['cursor','reportId']) if(params[key]&&handles.has(params[key]))
          params[key]=handles.get(params[key]);
        const result=await call(name,params);
        if(sha256) {assert.equal(hash(result),sha256);continue;}
        const expected=structuredClone(data);
        // A static saved workspace owns its cursors. Only the fresh summary
        // has a random report ID and the client never sends it back.
        if(name==='run_saved'&&expected.summary?.reportId){
          const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
          assert.match(expected.summary.reportId,uuid);
          assert.match(result.summary.reportId,uuid);
          expected.summary.reportId=result.summary.reportId;
        }
        for(const key of ['next','reportId']) {
          const recorded=expected.findings?.[key],fresh=result.findings?.[key];
          if(!recorded) continue;
          assert.match(recorded,key==='next'?/^[A-Za-z0-9_-]{48}$/:/^[0-9a-f-]{36}$/);
          assert.ok(fresh);
          if(handles.has(recorded)) assert.equal(handles.get(recorded),fresh);
          handles.set(recorded,fresh);
          expected.findings[key]=fresh;
        }
        assert.deepEqual(result,expected);
      }
    }
    return author.accepted?.saved;
  });
}

function validateEvents(c,intent,summary,rows,f) {
  assert.equal(intent.by,c.by);
  assert.equal(intent.groupBy,c.groupBy);
  assert.equal(intent.outcome,c.outcome);
  assert.equal(intent.output.view,'rows');
  if(c.limit) assert.equal(intent.output.limit,c.limit);
  assert.deepEqual(intent.sequence.map(({from,withinSeconds,...rest})=>
    [from,...Object.values(rest),...withinSeconds?[withinSeconds]:[]]),c.events);
  const e=f.host.evidence;
  const groups={};
  for(const row of rows) {
    assert.equal(row.trace.length,c.events.length);
    const item=e[c.by==='order'?'orders':c.by+'s'].find(x=>x.ref===row.ref);
    let rev;
    for(const [i,[stream,value,gap]] of c.events.entries()) {
      const {ref,at}=row.trace[i];
      const src=e[stream].find(x=>x.ref===ref);
      assert.equal(src.at,at);
      assert.equal(src[c.by],item.order??item.ref);
      if(i) assert.ok(at>row.trace[i-1].at&&at-row.trace[i-1].at<=gap);
      assert.equal(src.result??src.event??src.outcome??src.state??src.revision,value==='candidate'?e.scope.candidate:value);
      if(src.revision) {rev??=src.revision;assert.equal(src.revision,rev);}
    }
    const key=c.by==='order'?e.requests.find(x=>x.order===item.order).route:item[c.groupBy];
    const g=groups[key]??={key,[c.by+'s']:0};
    g[c.by+'s']++;
    if(c.by==='order') g.orderValueMinor=(g.orderValueMinor??0)+amounts[row.ref];
  }
  if(c.by==='order') assert.equal(summary.orderValueMinor,rows.reduce((n,r)=>n+amounts[r.ref],0));
  assert.deepEqual(summary.groups.toSorted((a,b)=>a.key.localeCompare(b.key)),Object.values(groups).sort((a,b)=>a.key.localeCompare(b.key)));
  return rows.map(row=>row.ref);
}

function validateCosts(intent,rows) {
  const column=(path,category)=>Object.keys(intent.select).find(name=>{
    const [alias,...parts]=intent.select[name].split('.');
    const step=intent.from.find(s=>s.as===alias);
    return parts.join('.')===path&&(!category||step.where?.some(w=>w.field==='categories[].category'&&w.value===category));
  });
  const name=column('projects[].project')??column('categories[].project');
  const keys=[column('categories[].deltaMinor','storage'),column('categories[].deltaMinor','compute'),
    column('projects[].count'),column('projects[].budgetMinor')];
  assert.ok(name&&keys.every(Boolean));
  return rows.map(row=>{
    assert.deepEqual(keys.map(k=>row[k]),billing[row[name]]);
    assert.ok(Object.values(row.trace).every(Number.isInteger));
    return row[name];
  });
}

export async function verifyVariant(id,saved,variant) {
  const c=criteria[id],expected=c.expected[variant],f=world(variant).get(c.scope);
  if(!c.by) {
    const inputs=Object.entries(saved.intent.inputs);
    assert.equal(inputs.length,1);
    const [[name,{type,min,max}]]=inputs;
    assert.deepEqual([type,min,max],['integer',0,5000]);
    f.args={[name]:variant==='raise'?751:750};
  }
  const {summary,rows,complete}=await replay(f,saved);
  assert.ok(complete);
  const count=summary[{application:'matchedApplications',service:'matchedServices',order:'matchedOrders'}[c.by]??'matchedRows'];
  if(expected===null) {
    assert.equal(summary.status,'inconclusive');
    assert.ok(summary.gaps.length);
    assert.equal(count,null);
    assert.equal(rows.length,0);
    if(id==='escalation') assert.deepEqual(summary.gaps,['incomplete_incidents']);
    return;
  }
  assert.equal(summary.status,c.by?'observed':'evaluated');
  assert.equal(count,expected.length);
  const ids=c.by?validateEvents(c,saved.intent,summary,rows,f):validateCosts(saved.intent,rows);
  assert.deepEqual(ids.sort(),expected);
}
