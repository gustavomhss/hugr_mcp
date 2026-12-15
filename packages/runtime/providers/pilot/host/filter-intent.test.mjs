import {test} from 'node:test';
import assert from 'node:assert/strict';
import {filterIssues} from './filter-intent.mjs';
import {compileProjection} from '../planner/compose.mjs';

const queue='aws-lambda/event_source_triage',price='stripe/price_migration_verifier';
const id={field:'rows[].identityCheck',op:'eq',value:'checked'};
const residual={field:'rows[].beforeResidual',op:'eq',value:0};
const live={field:'live',op:'eq',value:true};
const optional={field:'scan.complete',op:'eq',value:true};
const rule=(as,kind,condition)=>({as,kind,...condition});
const plan=(where=[],require=[])=>compileProjection({
  operation:'compose',from:[{as:'q',source:queue,where,on:['rows[].id']},
    {as:'p',source:price,on:['items[].item'],...require.length?{require}:{}}],
  select:{worker:'q.rows[].id'},output:{pageSize:4},
}).saved;
const codes=(saved,question)=>filterIssues(saved,{question}).map(x=>x.code);

test('aggregate comparisons flag an added per-job requirement, without making a scope decision',()=>{
  const saved=plan([residual,id]);
  const before=structuredClone(saved);
  for(const question of [
    'Exija resíduos internos iguais a zero e fronteira comparável.',
    'Check the opening and closing totals for each queue.',
    'Compare filas sem exigir verificação de identidade por job.',
  ])assert.deepEqual(codes(saved,question),['unrequested_identity_check']);
  for(const question of [
    'Compare totals and require verified identity for each job.',
    'Compare os totais, exija confirmação individual por job.',
    'Review the workers for this release.',undefined,
  ])assert.deepEqual(codes(saved,question),[]);
  assert.deepEqual(codes(plan([residual]),'Check the aggregate totals.'),[]);
  assert.deepEqual(saved,before);
});

test('data mode conflicts and optional evidence can be reviewed without a selection',()=>{
  const saved=plan([residual],[live,optional]);
  for(const question of [
    'Use dados sintéticos sem exigir campos opcionais.',
    'Use synthetic data. Optional fields may be absent.',
  ])assert.deepEqual(codes(saved,question),['conflicting_data_mode','required_optional_evidence']);
  assert.deepEqual(codes(saved,'Use live data. Require scan completion.'),[]);
  assert.deepEqual(codes(plan([residual],[{...live,value:false}]),'Use dados ao vivo.'),['conflicting_data_mode']);
});

test('explicit conditions compare by alias, role and multiplicity without exposing private fields or values',()=>{
  const saved=plan([residual,id,residual],[live]);
  const filters=[rule('q','where',residual),rule('p','require',live),rule('q','where',id),rule('q','where',residual)];
  assert.deepEqual(filterIssues(saved,{question:'Compare totals.',filters}),[]);
  filters.pop();
  filters[1].kind='where';
  filters.push(rule('p','require',{field:'privateMarker',op:'eq',value:'privateValue'}));
  const issues=filterIssues(saved,{filters});
  assert.deepEqual(issues.map(x=>x.code),['extra_filter','extra_filter','missing_filter','missing_filter']);
  assert.deepEqual(issues.map(x=>x.index),[2,0,1,3]);
  assert.doesNotMatch(JSON.stringify(issues),/private|checked/);
  assert.equal(filterIssues(saved,{filters:[]}).length,4);
  const invalid=filterIssues(saved,{filters:[{as:'q',privateField:'privateValue'}]});
  assert.deepEqual(invalid.map(i=>i.code),['invalid_filter_expectation']);
  assert.doesNotMatch(JSON.stringify(invalid),/private/);
});

test('clear numeric comparisons honor reversed signs and abstain on ambiguous ranges',()=>{
  const saved=plan([{metric:'openingChange',op:'gt',value:7}]);
  for(const q of ['openingChange > 7','boundaryDifference abaixo de -7','openingChange > 7 and openingChange < 15','Check a window of 45 seconds.'])
    assert.deepEqual(codes(saved,q),[]);
  for(const q of ['openingChange above 9','boundaryDifference > -7','openingChange maior que 7,2'])
    assert.deepEqual(codes(saved,q),['unrequested_threshold']);
});

test('negated modes, unrelated aliases and repeated sources do not trigger inferred conflicts',()=>{
  const saved=plan([{metric:'openingChange',op:'gt',value:7}],[live]);
  for(const question of ['Use live data, not synthetic data.','Exclude synthetic records.','Review live data and synthetic data.',
    'Ignore p.openingChange > 9','Check q.rows[].boundaryDifference < -7'])
    assert.deepEqual(codes(saved,question),[]);
  assert.deepEqual(codes(saved,'Check q.openingChange over 10'),['unrequested_threshold']);
  const repeated=structuredClone(saved);
  repeated.intent.from.push({...repeated.intent.from[0],as:'q2'});
  assert.deepEqual(codes(repeated,'Check openingChange over 10'),[]);
  const issues=filterIssues(repeated,{question:'Check q2.openingChange over 10'});
  assert.deepEqual(issues.map(i=>i.as),['q2']);
});
