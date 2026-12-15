import test from 'node:test';
import assert from 'node:assert/strict';
import { diagnosticContracts, diagnosticFields } from '../../composition/contracts.mjs';
import { definitions } from './definitions.mjs';
import { discover, outputInfo } from './index.mjs';

// Mandatory integration gate: the actual pinned v1.4 Zod-derived JSON schemas,
// not a mocked map and not provider payloads. Run with --import tsx.
const selected = definitions.map(d => d.source);
test('all advertised paths and types agree with actual v1.4 diagnostic contracts', () => {
  const registry = diagnosticContracts();
  const real = diagnosticFields(selected);
  assert.equal(new Set(selected).size, selected.length);
  for (const d of definitions) {
    assert.ok(registry.has(d.source), d.source);
    const info = outputInfo(d.id); // forces validation of all cards
    assert.equal(info.available, true);
    assert.deepEqual(info.input.args, real[d.source].args);
    for (const [path, type] of Object.entries(d.fields)) assert.equal(real[d.source].fields[path], type, `${d.source}:${path}`);
    for (const row of [info.rows, info.groups].filter(Boolean)) {
      assert.equal(real[d.source].fields[row.path], 'array');
      for (const [field, type] of Object.entries(row.fields))
        assert.equal(real[d.source].fields[row.path + '[].' + field], type);
    }
    for (const key of d.keys) assert.ok(Object.hasOwn(real[d.source].fields, key), key);
  }
});
test('public discovery only returns the host selected real diagnostics and frozen card shape', () => {
  const selected = ['stripe/payment_failure_triage', 'sentry/deploy_regression_report'];
  const result = discover({text:'Quais pedidos ficaram sem pagamento na nova versão?', selected});
  assert.equal(result.cards.length, 2);
  for (const c of result.cards) {
    assert.ok(selected.includes(c.source));
    assert.deepEqual(Object.keys(c).sort(), ['id','source','measure','grain','unit','clock','keys','fields','modes','requires'].sort());
  }
  assert.ok(result.missing.includes('requires_host_evidence:checkout_linkage'));
  assert.ok(discover({text:'Datadog latency', selected}).missing.includes('provider_unavailable:datadog'));
});

test('catalog search ranks distinct signals within selection and returns copies of literal domains',async()=>{
  const {catalogEntry,findDiagnostics}=await import('./diagnostics.mjs');
  const monitor='cloudflare/incident_triage',manifest='vercel/route_exposure_audit';
  const all=catalogEntry().sources.map(id=>({id}));
  assert.equal(findDiagnostics(all,'monitor interruption interrupted minutes')[0].source,monitor);
  assert.equal(findDiagnostics(all,'approved manifest revised destination route')[0].source,manifest);
  const hits=findDiagnostics(all.filter(s=>s.id!==monitor),'monitor interrupted minutes');
  assert.equal(hits.some(s=>s.source===monitor),false);
  assert.deepEqual(findDiagnostics(all,'and the with or a'),[]);
  const options=catalogEntry(manifest).allowedValues;
  assert.ok(options['rows[].destination'].includes('persistent'));
  assert.equal(options['rows[].route'],undefined);
  options['rows[].destination'].push('made_up');
  assert.ok(!catalogEntry(manifest).allowedValues['rows[].destination'].includes('made_up'));
});

test('catalog preserves nullable fields through object and array paths across the registry',async()=>{
  const {catalogEntry}=await import('./diagnostics.mjs');
  for(const source of catalogEntry().sources) {
    const {fields,nullableFields,fieldNotes}=catalogEntry(source);
    for(const key of [...nullableFields,...Object.keys(fieldNotes)]) assert.ok(Object.hasOwn(fields,key),source+':'+key);
  }
  const charges=catalogEntry('supabase/fleet_cost_audit');
  assert.ok(charges.nullableFields.includes('reconciliation.totalDeltaMinor'));
  assert.ok(charges.nullableFields.includes('projects[].budgetMinor'));
  assert.ok(!charges.nullableFields.includes('duplicateLines'));
  const name='sentry/pre_deploy_baseline_snapshot';
  const selected=catalogEntry(name);
  assert.ok(selected.nullableFields.includes('projects[].count'));
  assert.ok(selected.nullableFields.includes('exactTotal'));
  assert.ok(!selected.nullableFields.includes('minimumTotal'));
  assert.match(selected.fieldNotes.excludedProjects,/supplied manifest/);
  selected.fieldNotes.exactTotal='modified';
  assert.match(catalogEntry(name).fieldNotes.exactTotal,/Zero is exact/);
});
