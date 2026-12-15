import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {mkdtempSync,rmSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {fileURLToPath} from 'node:url';
import {catalogEntry} from '../catalog/diagnostics.mjs';
import {describeMeasurements} from '../catalog/measurements.mjs';
import {reviewIntent,checkIntent} from './review.mjs';

const path=p=>fileURLToPath(new URL(p,import.meta.url));
const source='aws-lambda/event_source_triage';
const field='rows[].boundaryDifference';
const metric='q.openingChange';
const predicate=(op,value)=>({field,op,value});
const change=(op,value)=>({metric,op,value});
const plan=(...where)=>({intent:{operation:'compose',from:[{as:'q',source,where}],
  inputs:{cut:{type:'integer',min:-30,max:-2}},limit:5}});

test('reviewed measurements resolve to numeric public fields of the right source',()=>{
  let count=0;
  for(const id of catalogEntry().sources){
    const {fields,measurements}=describeMeasurements(catalogEntry(id));
    for(const [path,definition] of Object.entries(measurements??{})){
      assert.equal(fields[path],'number',id+' '+path);
      assert.ok(definition.unit&&definition.formula);
      if(definition.metric)assert.ok(definition.negative&&definition.positive&&[1,-1].includes(definition.factor));
      count++;
    }
  }
  assert.ok(count>=12);
  assert.equal(describeMeasurements(catalogEntry('vercel/artifact_storage_audit')).measurements[field],undefined);
});

test('probe the boundary and mirror in the public metric, retaining null and distinguishing strict equality',()=>{
  const q=plan(predicate('lt',-5));
  const [{examples,meaning}]=reviewIntent(q).filters;
  assert.equal(meaning,'q.openingChange > 5');
  for(const [x,raw,ok] of [[6,-6,true],[5,-5,false],[4,-4,false],[-5,5,false],[0,0,false],[null,null,null]]){
    assert.deepEqual(examples.find(e=>e.metricValue===x),{metricValue:x,raw,matched:ok});
  }
  assert.equal(checkIntent(q,[change('gt',5)]),undefined);
  const wrong=checkIntent(q,[change('gt',4)]);
  assert.deepEqual(wrong.counterexample,{metricValue:5,raw:-5,matched:false,wanted:true});
  assert.equal(checkIntent(q,[change('eq',5)]).error,'intent_mismatch');
  assert.equal(checkIntent(q,[]).error,'missing_expectation');
  assert.equal(checkIntent(q,[change('gt',5),change('gt',5)]).error,'unexpected_expectation');
  assert.equal(checkIntent(plan(),[change('gt',5)]).error,'unexpected_expectation');
});

test('multiple bounds are a multiset, dynamic thresholds bind by exact input and polarity',()=>{
  const q=plan(predicate('gt',-10),predicate('lt',-5));
  assert.equal(checkIntent(q,[change('gt',5),change('lt',10)]),undefined);
  assert.equal(checkIntent(q,[change('gt',5)]).error,'missing_expectation');
  const variable=plan(predicate('lt',{input:'cut'}));
  assert.equal(reviewIntent(variable).filters[0].meaning,'q.openingChange > -$cut');
  assert.equal(checkIntent(variable,[change('gt',{input:'cut',negate:true})]),undefined);
  for(const v of [5,{input:'cut'},{input:'another',negate:true}])
    assert.equal(checkIntent(variable,[change('gt',v)]).error,'intent_mismatch');
  for(const at of [-30,-2]){
    const probes=reviewIntent(variable).filters[0].examples.filter(p=>p.at===at);
    assert.equal(probes.find(p=>p.raw===at).matched,false);
    assert.equal(probes.find(p=>p.raw===at-1).matched,true);
  }
});

test('CLI preview and checked save share the same plan, a conflicting operator file emits no saved bytes',t=>{
  const dir=mkdtempSync(join(tmpdir(),'hugr-review-'));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const file=join(dir,'expected.json');
  const cli=(mode,...extra)=>spawnSync(process.execPath,[path('../../../bin/local-pilot.mjs'),mode,
    path('../../../examples/build-growth.json'),path('../planner/examples/compose-build.yaml'),...extra],{encoding:'utf8'});
  const preview=cli('plan');
  assert.equal(preview.status,0,preview.stderr);
  const {review}=JSON.parse(preview.stdout);
  assert.equal(review.filters[0].meaning,'cache.stageChange > 0');
  const check=op=>{
    writeFileSync(file,JSON.stringify([{metric:'cache.stageChange',op,value:0},{metric:'assets.netChange',op:'eq',value:0}]));
    return cli('save','--expect',file);
  };
  const bad=check('lt');
  assert.equal(bad.status,1);
  assert.equal(bad.stdout,'');
  assert.equal(JSON.parse(bad.stderr).error,'intent_mismatch');
  const ok=check('gt');
  assert.equal(ok.status,0,ok.stderr);
  assert.equal(JSON.parse(ok.stdout).digest,review.digest);
});
