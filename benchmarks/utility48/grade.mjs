import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { isDeepStrictEqual } from 'node:util';

const runtimeRequire = createRequire(new URL('../../packages/runtime/package.json', import.meta.url));
const { AjvJsonSchemaValidator } = runtimeRequire('@modelcontextprotocol/sdk/validation/ajv');
const schemas = new AjvJsonSchemaValidator();

/** Grade submitted JSON against a previously frozen, independent rubric. */
export function gradeAnswer(task, oracle, answer) {
  assert.equal(oracle.caseId, task.id, 'Oracle/task identity mismatch');
  const validate = schemas.getValidator(task.answerSchema);
  assert.equal(validate(oracle.expectedAnswer).valid, true, 'Oracle violates public answer schema');
  const seen = new Set();
  let maximum = 0;
  const rubric = oracle.rubric.map(item => {
    assert.equal(item.rule, 'exact_json_fields', 'Unsupported rubric rule');
    assert.ok(Number.isInteger(item.points) && item.points > 0, 'Invalid rubric weight');
    assert.ok(Array.isArray(item.fields) && item.fields.length > 0, 'Empty rubric item');
    const fields = item.fields.map(field => {
      assert.ok(Object.hasOwn(oracle.expectedAnswer, field), 'Rubric field absent from oracle');
      assert.ok(!seen.has(field), 'Rubric double-counts a field');
      seen.add(field);
      return { field, correct: Object.hasOwn(answer ?? {}, field) && isDeepStrictEqual(answer[field], oracle.expectedAnswer[field]) };
    });
    maximum += item.points;
    const correct = fields.every(field => field.correct);
    return { id: item.id, possible: item.points, awarded: correct ? item.points : 0, fields };
  });
  assert.equal(maximum, 100, 'Each frozen rubric must total 100 points');
  assert.deepEqual([...seen].sort(), Object.keys(oracle.expectedAnswer).sort(), 'Rubric does not cover every expected field');
  const schema = validate(answer);
  const awarded = rubric.reduce((sum, item) => sum + item.awarded, 0);
  return {
    caseId: task.id,
    schemaValid: schema.valid,
    schemaError: schema.valid ? null : schema.errorMessage,
    points: awarded,
    maximum,
    fullyCorrect: schema.valid && awarded === maximum,
    rubric,
    // Review prompts, not automatically asserted critical failures.
    criticalErrorReview: oracle.criticalErrors,
  };
}
