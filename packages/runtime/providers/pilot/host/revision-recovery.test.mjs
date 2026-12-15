import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import {examples} from '../../sentry.examples.mjs';
import {parseDeclaration} from './declaration.mjs';
import {discovery} from './discovery.mjs';

const file=name=>readFileSync(new URL(name,import.meta.url),'utf8');
const host=name=>JSON.parse(file('../../../examples/'+name+'.json'));
const query=name=>parseDeclaration(file('../planner/examples/'+name+'.yaml'));
const signal=new AbortController().signal;
const invoke=(session,name,args={})=>session.tools.get(name).invoke(args,signal);

function setup(t,raw=host('build-growth'),reads=0) {
  const deps={clock:()=>1700000400000,fetchImpl:()=>assert.fail('unexpected provider request')};
  const app=discovery(new Map([['shop',{host:raw,reads,deps}],['other',{host:raw,reads,deps}]]));
  t.after(()=>app.close());
  const call=async(name,args)=>(await invoke(app,name,args)).structuredContent;
  return {app,save:declaration=>call('save_query',{scope:'shop',declaration}),
    revise:(digest,declaration,extra)=>call('revise_query',{digest,declaration,...extra})};
}

test('a failed repair preserves the old report, a successful one replaces it and invalidates its handles',async t=>{
  const {app,save,revise}=setup(t);
  const input=query('compose-build');
  input.from[0].where[0].value=-1;
  input.limit=1;
  assert.equal((await revise('a'.repeat(64),input)).error,'save_required');
  const {digest}=await save(input);
  const prior=app.accepted;
  const frozen=structuredClone(prior.saved);
  const report=await invoke(prior.session,'smart_query_saved');
  assert.equal(report.structuredContent.findings.matchedRows,2);
  const cursor=(await invoke(prior.session,'smart_query_page')).structuredContent.findings.next;
  assert.ok(cursor);
  assert.equal((await revise(digest,input)).error,'unchanged_query');
  const invalid=await revise(digest,{...input,select:{bad:'cache.rows[].notPublic'}});
  assert.equal(invalid.error,'unknown_field');
  assert.ok(invalid.path&&invalid.hint);
  assert.doesNotMatch(JSON.stringify(invalid),/notPublic/);
  assert.equal(app.accepted,prior);
  const rest=await invoke(prior.session,'smart_query_page',{cursor});
  assert.equal(rest.structuredContent.findings.returned,1);
  const fixed=query('compose-build');
  const repeated=await save(fixed);
  assert.equal(repeated.error,'already_saved');
  assert.equal(repeated.digest,digest);
  assert.match(repeated.hint,/revise_query/);
  const [replacement,stale]=await Promise.all([revise(digest,fixed),revise(digest,input)]);
  assert.equal(replacement.previousDigest,digest);
  assert.notEqual(replacement.digest,digest);
  assert.equal(stale.error,'stale_digest');
  assert.equal(app.accepted.saved.digest,replacement.digest);
  assert.deepEqual(prior.saved,frozen);
  assert.notEqual(app.accepted.session,prior.session);
  assert.equal((await invoke(prior.session,'smart_query_saved')).isError,true);
  assert.equal((await invoke(prior.session,'smart_query_page',{cursor})).isError,true);
  const next=await invoke(app.accepted.session,'smart_query_saved');
  assert.equal(next.structuredContent.findings.matchedRows,1);
  assert.equal((await invoke(app.accepted.session,'smart_query_page',{cursor})).isError,true);
  app.close();
  assert.equal((await revise(replacement.digest,input)).error,'session_closed');
});

test('revising cannot swap scopes, inject a saved envelope or drop a prerequisite',async t=>{
  const {app,save,revise}=setup(t);
  const input=query('compose-build');
  const {digest}=await save(input);
  const previous=app.accepted;
  assert.ok((await revise(digest,input,{scope:'other'})).error);
  assert.ok((await revise(digest,previous.saved)).error);
  const relaxed=structuredClone(input);
  delete relaxed.from[1].require;
  assert.equal((await revise(digest,relaxed)).error,'revision_changes_scope_or_guard');
  const renamed=structuredClone(input);
  renamed.from[1].as='alternate';
  renamed.select.growthBytes='alternate.knownGrowth';
  assert.equal((await revise(digest,renamed)).error,'revision_changes_scope_or_guard');
  assert.equal(app.accepted,previous);
});

test('the real-data requirement cannot be removed or inverted by a repair',async t=>{
  for(const key of ['require','where']) {
    const {save,revise}=setup(t,host('recipes/portable.host'));
    const input=query('compose-paid');
    input.from[0][key]=[{field:'synthetic',op:'eq',value:false}];
    const {digest}=await save(input);
    assert.ok(digest);
    input.from[0][key][0].value=true;
    assert.equal((await revise(digest,input)).error,'revision_changes_scope_or_guard');
    delete input.from[0][key];
    assert.equal((await revise(digest,input)).error,'revision_changes_scope_or_guard');
  }
});

test('a provider-backed plan cannot acquire a second read budget',async t=>{
  const raw=host('build-growth');
  const id='sentry/deploy_regression_report';
  raw.sources.push({id,options:examples[id].options,connection:{region:'global'}});
  const {app,save,revise}=setup(t,raw,1);
  const spec=query('compose-build');
  spec.from.push({as:'release',source:id});
  spec.select.state='release.state';
  const {digest}=await save(spec);
  assert.ok(digest);
  assert.equal((await revise(digest,{...spec,limit:2})).error,'revision_requires_local_plan');
  assert.equal(app.accepted.saved.digest,digest);
});

test('revising linked events preserves identity and invalidates the previous report',async t=>{
  const {app,save,revise}=setup(t,host('pilot/services'));
  const spec=query('service-incidents');
  const {digest}=await save(spec);
  assert.ok(digest);
  const prior=app.accepted.session;
  spec.sequence[1].withinSeconds=10;
  const next=await revise(digest,spec);
  assert.equal(next.previousDigest,digest);
  assert.equal((await invoke(prior,'smart_query_saved')).isError,true);
  const result=await invoke(app.accepted.session,'smart_query_saved');
  assert.equal(result.structuredContent.findings.matchedServices,0);
});
