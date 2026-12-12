import assert from 'node:assert/strict';
import test from 'node:test';
import { gradeAnswer } from './grade.mjs';

const task = {
  id: 'grading-control',
  answerSchema: {
    type: 'object', additionalProperties: false,
    required: ['resolved', 'failurePercent', 'unknown'],
    properties: {
      resolved: { type: 'integer', minimum: 0 },
      failurePercent: { type: ['number', 'null'] },
      unknown: { type: 'integer', minimum: 0 },
    },
  },
};
const oracle = {
  caseId: task.id,
  expectedAnswer: { resolved: 8, failurePercent: 25, unknown: 2 },
  rubric: [
    { id: 'denominator', points: 60, fields: ['resolved', 'failurePercent'], rule: 'exact_json_fields' },
    { id: 'retention', points: 40, fields: ['unknown'], rule: 'exact_json_fields' },
  ],
  criticalErrors: ['Including unknown outcomes in the resolved denominator.'],
};

test('wrong denominator and dropped unknown evidence cannot receive passing credit', () => {
  assert.equal(gradeAnswer(task, oracle, { unknown: 2, failurePercent: 25, resolved: 8 }).fullyCorrect, true);
  const wrong = gradeAnswer(task, oracle, { resolved: 10, failurePercent: 20, unknown: 2 });
  assert.equal(wrong.points, 40);
  assert.equal(wrong.fullyCorrect, false);
  const omitted = gradeAnswer(task, oracle, { resolved: 8, failurePercent: 25 });
  assert.equal(omitted.points, 60);
  assert.equal(omitted.schemaValid, false);
});

test('extra unsupported claims fail public format even when expected fields match', () => {
  const result = gradeAnswer(task, oracle, { ...oracle.expectedAnswer, providerOutage: true });
  assert.equal(result.points, 100);
  assert.equal(result.schemaValid, false);
  assert.equal(result.fullyCorrect, false);
});

test('incomplete or double-counted rubrics are invalid evidence', () => {
  assert.throws(() => gradeAnswer(task, { ...oracle, rubric: [oracle.rubric[0]] }, oracle.expectedAnswer));
  assert.throws(() => gradeAnswer(task, {
    ...oracle,
    rubric: [oracle.rubric[0], { ...oracle.rubric[1], fields: ['resolved'] }],
  }, oracle.expectedAnswer));
});
