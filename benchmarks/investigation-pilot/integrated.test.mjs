import test from 'node:test';
import assert from 'node:assert/strict';
import { analyze, openReport } from '../../packages/runtime/providers/pilot/evidence/index.mjs';
import { cases } from './cases.mjs';
import { score, inspectReport } from './evaluation.mjs';
import { challenges, check, scaleInput, scaleIds } from './challenges.mjs';

// Target only the two supported question types. Score actual decisions and
// paged records against the separate evaluator, never pass it to the candidate.
for (const c of cases().filter(c => c.data.orders)) {
  test('checkout report and exact exception set ' + c.id, () => {
    const input = {question:c.question, ...c.data};
    const report = openReport(input);
    try {
      const {action, status, metrics, gaps, refs} = report.summary;
      const exceptions = [];
      let cursor, total;
      do {
        const p = report.readPage({fields:['ref'],limit:7,...(cursor ? {cursor} : {})});
        total = p.total;
        exceptions.push(...p.rows.map(r=>r.ref));
        cursor = p.next;
        assert.ok(exceptions.length <= c.data.orders.length);
      } while (cursor);
      if (total !== null) assert.equal(exceptions.length,total);
      const result = score(c,{decision:action,status,metrics,gaps,refs,
        exceptions:total === null ? null : exceptions});
      assert.ok(result.pass,JSON.stringify(result));
      assert.deepEqual(report.summary,analyze(input));
    } finally { report.close(); }
  });
}
for (const c of challenges()) test('linked evidence ' + c.id, () => check(c,analyze));
test('iterate 1500 exceptions from 10000 orders without a gap or duplicate', () => {
  const result = inspectReport(openReport,scaleInput(),scaleIds(),{limit:100});
  assert.equal(result.returned,1500);
  assert.equal(result.pageCount,15);
  assert.equal(result.summary.metrics.atRiskMinor,15000000);
});
