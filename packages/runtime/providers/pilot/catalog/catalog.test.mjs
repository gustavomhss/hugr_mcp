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
