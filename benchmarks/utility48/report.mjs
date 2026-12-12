// Recompute recorded outcomes; this does not run a model.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gradeAnswer } from './grade.mjs';
import { verifySession } from './verify.mjs';
const here = dirname(fileURLToPath(import.meta.url));
const readJSON = async path => JSON.parse(await readFile(path, 'utf8'));

export function comparePair(conventional, hugr) {
  const costs = row => ({ operations: row.totals.operations,
    sdkRequestAndResultBytes: row.totals.mcpCallRequestBytes + row.totals.mcpCallResponseBytes
      + row.totals.discoveryRequestBytes + row.totals.discoveryResponseBytes,
    consumerRequestAndPresentedBytes: row.totals.consumerRequestBytes + row.totals.presentedBytes });
  const left = costs(conventional), right = costs(hugr);
  const differences = [hugr.grade.points - conventional.grade.points,
    Number(hugr.grade.schemaValid) - Number(conventional.grade.schemaValid),
    ...Object.keys(left).map(key => left[key] - right[key])];
  const positive = differences.some(value => value > 0), negative = differences.some(value => value < 0);
  const outcome = positive && negative ? 'tradeoff' : positive ? 'gain' : negative ? 'regression' : 'tie';
  return { caseId: conventional.caseId, conventionalSession: conventional.sessionId, hugrSession: hugr.sessionId,
    quality: { conventional: { points: conventional.grade.points, schemaValid: conventional.grade.schemaValid },
      hugr: { points: hugr.grade.points, schemaValid: hugr.grade.schemaValid } },
    conventionalCosts: left, hugrCosts: right, automaticDominance: outcome,
    scope: 'Recorded quality/cost dimensions; independent critical-error review is a separate required receipt.' };
}

export async function buildReport({ sessionsRoot, manifestPath, launcher, blobDir, replay = true }) {
  const order = await readJSON(join(here, 'order.json'));
  const tasks = await readJSON(join(here, 'public/cases.json'));
  const oracles = await readJSON(join(here, 'private/oracles.json'));
  assert.equal(order.sessions.length, 14);
  assert.equal(new Set(order.sessions.map(row => row.sessionId)).size, 14);
  const sessions = [];
  for (const scheduled of order.sessions) {
    const recorded = await verifySession(join(sessionsRoot, scheduled.sessionId), { replay,
      overrides: { manifestPath, launcher, blobDir } });
    assert.equal(recorded.caseId, scheduled.caseId);
    assert.equal(recorded.arm, scheduled.arm);
    const task = tasks.find(row => row.id === recorded.caseId);
    const oracle = oracles.oracles.find(row => row.caseId === recorded.caseId);
    assert.ok(task && oracle);
    sessions.push({ sessionId: scheduled.sessionId, ...recorded, grade: gradeAnswer(task, oracle, recorded.submitted) });
  }
  assert.equal(new Set(sessions.map(row => row.manifestSha256)).size, 1);
  assert.equal(new Set(sessions.map(row => row.archiveSha256)).size, 1);
  const pairs = tasks.map(task => {
    const pair = sessions.filter(row => row.caseId === task.id);
    assert.equal(pair.length, 2);
    const conventional = pair.find(row => row.arm === 'conventional'), hugr = pair.find(row => row.arm === 'hugr');
    assert.ok(conventional && hugr);
    return comparePair(conventional, hugr);
  });
  return { format: 'utility48-results/1', manifestSha256: sessions[0].manifestSha256,
    archiveSha256: sessions[0].archiveSha256, sessions, pairs,
    measurementLimits: { tokens: 'NOT_MEASURED', endToEndLatency: 'NOT_MEASURED', liveProviderCalls: 'NOT_RUN',
      modelDecisions: 'One recorded independent consumer per arm/case; replay does not regenerate model decisions.' } };
}

async function main(args) {
  assert.equal(args.length % 2, 0, 'Expected --name value pairs');
  const flags = {};
  for (let i = 0; i < args.length; i += 2) { assert.match(args[i], /^--[a-z-]+$/); flags[args[i].slice(2)] = args[i + 1]; }
  return buildReport({ sessionsRoot: resolve(flags.sessions), manifestPath: resolve(flags.manifest),
    launcher: resolve(flags.launcher), blobDir: resolve(flags.blobs), replay: flags.replay !== 'false' });
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try { process.stdout.write(JSON.stringify(await main(process.argv.slice(2)), null, 2) + '\n'); }
  catch (error) { process.stderr.write(String(error.stack) + '\n'); process.exitCode = 1; }
}
