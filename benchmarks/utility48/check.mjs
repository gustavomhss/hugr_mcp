// Replay historical observations against their immutable accepted artifact.
// Current product acceptance remains in the independent distribution lane.
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { verifyFreeze } from "./consumer.mjs";
import { buildReport } from "./report.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, "../..");
const results = join(here, "results");
const exec = promisify(execFile);
const sha256 = value => createHash("sha256").update(value).digest("hex");
const digestJSON = value => sha256(JSON.stringify(value));
const hashPattern = /^[a-f0-9]{64}$/;
async function readReceipt(path) {
  const data = await readFile(path);
  return { value: JSON.parse(data.toString("utf8")), sha256: sha256(data), bytes: data.length };
}
function indexedSessions(rows, expectedIds, label) {
  assert.ok(Array.isArray(rows), label + " sessions must be an array");
  assert.equal(rows.length, 14, label + " must contain all 14 sessions");
  const indexed = new Map();
  for (const row of rows) {
    assert.ok(row && typeof row === "object" && !Array.isArray(row), label + " session must be an object");
    assert.equal(typeof row.sessionId, "string", label + " session identity required");
    assert.ok(!indexed.has(row.sessionId), label + " duplicate session: " + row.sessionId);
    indexed.set(row.sessionId, row);
  }
  assert.deepEqual([...indexed.keys()].sort(), [...expectedIds].sort(), label + " session identities differ");
  return indexed;
}
function checkIndependentReceipts({ summary, critical, orchestration, order, manifestSha256, consumerTemplateSha256 }) {
  assert.equal(order.format, "utility48-order/1");
  assert.ok(Array.isArray(order.sessions) && order.sessions.length === 14);
  const ids = order.sessions.map(row => row.sessionId);
  assert.equal(new Set(ids).size, 14, "frozen schedule has duplicate identities");
  const recorded = indexedSessions(summary.sessions, ids, "summary");
  assert.equal(critical.format, "utility48-critical-review/1");
  assert.equal(critical.manifestSha256, manifestSha256);
  const reviewed = indexedSessions(critical.sessions, ids, "critical review");
  assert.equal(orchestration.format, "utility48-orchestration/1");
  assert.equal(orchestration.manifestSha256, manifestSha256);
  assert.equal(orchestration.consumerTemplateSha256, consumerTemplateSha256);
  const launched = indexedSessions(orchestration.sessions, ids, "orchestration");
  const agents = new Set();
  for (const scheduled of order.sessions) {
    const session = recorded.get(scheduled.sessionId);
    assert.equal(session.caseId, scheduled.caseId);
    assert.equal(session.arm, scheduled.arm);
    assert.equal(session.manifestSha256, manifestSha256);
    assert.equal(session.replay, "NOT_RUN", "checked-in summary must record its unexecuted replay honestly");
    assert.match(session.ledgerSha256, hashPattern);
    const review = reviewed.get(scheduled.sessionId);
    assert.equal(review.answerSha256, digestJSON(session.submitted), scheduled.sessionId + " reviewed answer differs");
    assert.equal(review.ledgerSha256, session.ledgerSha256, scheduled.sessionId + " reviewed ledger differs");
    assert.ok(Array.isArray(review.observedCriticalErrors), "critical-error observations must be explicit");
    assert.ok(review.observedCriticalErrors.every(item => typeof item === "string" && item.trim().length > 0));
    assert.ok(typeof review.reason === "string" && review.reason.trim().length > 0, "critical review requires reasoning");
    // Critical errors and unfavorable scores remain evidence, never a reason
    // to reject a correctly bound study result or demand favorable outcomes.
    const launch = launched.get(scheduled.sessionId);
    assert.equal(launch.launchOrdinal, scheduled.launchOrdinal);
    assert.equal(launch.forkTurns, "none");
    assert.equal(launch.modelOverride, null);
    assert.ok(typeof launch.agent === "string" && launch.agent.length > 0);
    assert.equal(launch.agent, session.consumerId, scheduled.sessionId + " consumer identity differs");
    assert.ok(!agents.has(launch.agent), "each session requires a fresh consumer agent");
    agents.add(launch.agent);
  }
}
function withoutReplay(report, expected) {
  const copy = JSON.parse(JSON.stringify(report));
  for (const session of copy.sessions) {
    assert.equal(session.replay, expected, "unexpected replay status");
    delete session.replay;
  }
  return copy;
}

export async function checkUtility48({
  archivePath = join(here, "product/hugr-mcp-0.1.0.tgz"),
  outputPath = join(root, "dist/utility48/verification.json"),
} = {}) {
  assert.equal(process.platform, "linux", "the accepted replay lane runs on Linux");
  const manifestPath = join(here, "freeze.json");
  const [manifestReceipt, summaryReceipt, criticalReceipt, orchestrationReceipt, orderReceipt, consumerTemplate, archive] = await Promise.all([
    readReceipt(manifestPath), readReceipt(join(results, "summary.json")), readReceipt(join(results, "critical-review.json")),
    readReceipt(join(results, "orchestration.json")), readReceipt(join(here, "order.json")),
    readFile(join(here, "CONSUMER.md")), readFile(archivePath),
  ]);
  const manifest = await verifyFreeze(manifestPath);
  assert.equal(summaryReceipt.value.format, "utility48-results/1");
  assert.equal(summaryReceipt.value.manifestSha256, manifestReceipt.sha256);
  assert.equal(summaryReceipt.value.archiveSha256, manifest.product.archiveSha256);
  assert.equal(archive.length, manifest.product.archiveBytes, "distribution archive size differs from the study freeze");
  assert.equal(sha256(archive), manifest.product.archiveSha256, "distribution archive differs from the study freeze");
  checkIndependentReceipts({ summary: summaryReceipt.value, critical: criticalReceipt.value, orchestration: orchestrationReceipt.value,
    order: orderReceipt.value, manifestSha256: manifestReceipt.sha256, consumerTemplateSha256: sha256(consumerTemplate) });
  const sessionsRoot = join(results, "sessions");
  const onDisk = await readdir(sessionsRoot, { withFileTypes: true });
  assert.ok(onDisk.every(entry => entry.isDirectory()), "sessions must contain only recorded session directories");
  assert.deepEqual(onDisk.map(entry => entry.name).sort(), orderReceipt.value.sessions.map(row => row.sessionId).sort());

  const temporary = await mkdtemp(join(tmpdir(), "hugr-utility48-replay-"));
  try {
    // Exact archive identity reuses the recorded PR #56 distribution acceptance.
    // Current product changes do not change this frozen historical replay.
    await exec("tar", ["-xzf", resolve(archivePath), "-C", temporary], { maxBuffer: 1_000_000 });
    const launcher = join(temporary, "package/bin/hugr-mcp.mjs");
    await verifyFreeze(manifestPath, launcher);
    const report = await buildReport({ sessionsRoot, manifestPath, launcher, blobDir: join(results, "blobs"), replay: true });
    assert.deepEqual(withoutReplay(report, "PASS"), withoutReplay(summaryReceipt.value, "NOT_RUN"),
      "replayed report differs from the recorded summary beyond the replay flag");
    assert.equal(report.sessions.length, 14);
    assert.equal(report.pairs.length, 7);
    const receipt = {
      format: "utility48-verification/1", generatedAt: new Date().toISOString(),
      manifestSha256: manifestReceipt.sha256,
      archive: { sha256: manifest.product.archiveSha256, bytes: archive.length,
        scope: "historical_frozen_distribution", baselineCommit: manifest.baselineCommit },
      toolchain: { node: process.version, platform: process.platform, architecture: process.arch },
      receipts: {
        summary: { sha256: summaryReceipt.sha256, bytes: summaryReceipt.bytes },
        criticalReview: { sha256: criticalReceipt.sha256, bytes: criticalReceipt.bytes },
        orchestration: { sha256: orchestrationReceipt.sha256, bytes: orchestrationReceipt.bytes },
        order: { sha256: orderReceipt.sha256, bytes: orderReceipt.bytes },
        consumerTemplate: { sha256: sha256(consumerTemplate), bytes: consumerTemplate.length },
      },
      report,
      scope: "Historical recorded-call replay against the frozen study product; no model decisions were regenerated. This does not establish utility of a changed product. Current product distribution acceptance is a separate required lane. Unfavorable outcomes remain valid study results.",
    };
    const content = JSON.stringify(receipt, null, 2) + "\n";
    await mkdir(dirname(outputPath), { recursive: true });
    await writeFile(outputPath, content, { flag: "wx" });
    return { sessions: report.sessions.length, pairs: report.pairs.length,
      fullyCorrect: report.sessions.filter(session => session.grade.fullyCorrect).length, verificationSha256: sha256(content) };
  } finally { await rm(temporary, { recursive: true, force: true }); }
}

async function main(args) {
  assert.equal(args.length % 2, 0, "Expected --archive PATH and/or --output PATH");
  const flags = {};
  for (let i = 0; i < args.length; i += 2) {
    assert.ok(["--archive", "--output"].includes(args[i]) && !Object.hasOwn(flags, args[i]), "Unknown or duplicate option");
    flags[args[i]] = resolve(args[i + 1]);
  }
  const verified = await checkUtility48({ archivePath: flags["--archive"], outputPath: flags["--output"] });
  process.stdout.write("HUGR_UTILITY48_VERIFIED " + JSON.stringify(verified) + "\n");
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try { await main(process.argv.slice(2)); }
  catch (error) { process.stderr.write(String(error.stack) + "\n"); process.exitCode = 1; }
}
