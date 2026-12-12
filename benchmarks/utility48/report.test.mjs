import assert from 'node:assert/strict';
import test from 'node:test';
import { comparePair } from './report.mjs';
const row = (points = 100, schemaValid = true, operations = 3, discoveryResponseBytes = 100) => ({
  caseId: 'control', sessionId: 'example', grade: { points, schemaValid },
  totals: { operations, mcpCallRequestBytes: 10, mcpCallResponseBytes: 100, discoveryRequestBytes: 10,
    discoveryResponseBytes, consumerRequestBytes: 20, presentedBytes: 200 },
});
test('extra discovery costs and mixed quality/cost outcomes remain visible', () => {
  assert.equal(comparePair(row(), row()).automaticDominance, 'tie');
  assert.equal(comparePair(row(), row(100, true, 4, 1000)).automaticDominance, 'regression');
  assert.equal(comparePair(row(80), row(100, true, 4, 1000)).automaticDominance, 'tradeoff');
  assert.equal(comparePair(row(80), row()).automaticDominance, 'gain');
  assert.equal(comparePair(row(), row(100, false)).automaticDominance, 'regression');
});
