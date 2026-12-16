// Can we raise invoice concurrency to 221 and keep 130 slots free?
// Did either side of the billing pool already have sustained queue pressure?
import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { isAbsolute, join } from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

const launcher = process.argv[2];
assert(process.argv.length === 3 && isAbsolute(launcher), "Expected one absolute launcher path");
const start = 1796083200;
const series = ["client", "server"].map(side => ({ pool: "billing", side }));
function samples(side, values, fields) {
  return values.flatMap((value, i) => value === null ? [] : [
    { pool: "billing", side, minute: start + 60 * i, ...fields(value) },
  ]);
}
const sources = [
  {
    id: "aws-lambda/concurrency_capacity_planner",
    data: {
      scopeAlias: "retail-east", capturedAt: start + 240, coverage: "complete",
      quota: 1250, unreserved: 208,
      functions: [
        { id: "invoices", reserved: 142 }, { id: "search", reserved: 530 },
        { id: "checkout", reserved: 370 }, { id: "digest", reserved: "unconfigured" },
      ],
    },
  },
  {
    id: "supabase/connection_pool_diagnostics",
    data: {
      project: "retail", series,
      utilization: { coverage: "complete", rows: [
        ...samples("client", [120, 170, 196, 160], connections => ({ connections, capacity: 200 })),
        ...samples("server", [22, 43, 49, 32], connections => ({ connections, capacity: 50 })),
      ] },
      queues: { coverage: "partial", rows: [
        ...samples("client", [0, 7, 3, 0], waiting => ({ waiting })),
        ...samples("server", [0, null, 5, 0], waiting => ({ waiting })),
      ] },
    },
  },
];

const lambda = "lambda_reservation_headroom";
const pool = "supabase_pool_pressure";
const client = new Client({ name: "billing-ops", version: "1" });
async function observe(name, query) {
  const result = await client.callTool({ name, arguments: query });
  assert(!result.isError);
  const { protocol, tool, findings } = result.structuredContent;
  assert.equal(protocol, "hugr/observation/1");
  assert.equal(tool, name);
  assert.deepEqual(findings.query, query);
  assert.match(findings.sourceSha256, /^[a-f0-9]{64}$/);
  return findings;
}

const cwd = await mkdtemp(join(tmpdir(), "billing-ops-"));
try {
  const file = join(cwd, "records.json");
  await writeFile(file, JSON.stringify({ version: 1, sources }), { mode: 0o600 });
  await client.connect(new StdioClientTransport({
    command: process.execPath, args: [launcher, file], cwd, env: { HOME: cwd, PATH: "" },
  }));
  const { tools } = await client.listTools();
  assert.deepEqual(tools.map(tool => tool.name).sort(), [lambda, pool]);

  const proposal = { functionAlias: "invoices", proposed: 221, floor: 130 };
  const invalid = await client.callTool({
    name: lambda, arguments: { ...proposal, scopeAlias: "other-region" },
  });
  assert.equal(invalid.isError, true);
  assert.deepEqual(JSON.parse(invalid.content[0].text), { error: "invalid_arguments" });
  assert.equal(invalid.structuredContent, undefined);

  // Peers reserve 900, so 1250 - 900 - 130 = 220 is the largest replacement.
  const over = await observe(lambda, proposal);
  const limit = await observe(lambda, { ...proposal, proposed: 220 });
  assert.equal(over.sourceSha256, limit.sourceSha256);
  const balance = { reason: "reconciled", current: 142, totalReserved: 1042 };
  assert.deepEqual(over.answer, {
    alternatives: { maxReplacement: 220, gapAtZero: 0, quotaIncreaseForProposal: 1, minimumPeersToCover: 1 },
    ...balance, decision: "below_floor", change: 79, projectedUnreserved: 129, margin: -1,
  });
  assert.deepEqual(limit.answer, {
    alternatives: { maxReplacement: 220, gapAtZero: 0, quotaIncreaseForProposal: 0, minimumPeersToCover: 0 },
    ...balance, decision: "within_floor", change: 78, projectedUnreserved: 130, margin: 0,
  });

  // 170/200 and 196/200 qualify at 85%. The first server queue count is missing
  // during the two high minutes, so only the client establishes persistence.
  const window = { project: "retail", start, minutes: 4 };
  const review = await observe(pool, { ...window, reviewAtPercent: 85 });
  assert.equal(review.answer.decision, "persistent_observed");
  const clientRun = {
    start: start + 60, minutes: 2, peakWaiting: 7, peakWaitingMinute: start + 60, maxUtilizationPercent: 98,
  };
  const serverRun = {
    start: start + 120, minutes: 1, peakWaiting: 5, peakWaitingMinute: start + 120, maxUtilizationPercent: 98,
  };
  const gap = { minute: start + 60, utilization: "known", queue: "missing" };
  assert.deepEqual(review.answer.series, [
    { ...series[0], highUtilization: [clientRun], highWithQueue: [clientRun], gaps: [] },
    {
      ...series[1], highUtilization: [{ ...serverRun, start: start + 60, minutes: 2 }],
      highWithQueue: [serverRun], gaps: [gap],
    },
  ]);

  // At 86% both server readings still qualify, but the missing queue could change the answer.
  const stricter = await observe(pool, { ...window, reviewAtPercent: 86 });
  assert.equal(stricter.sourceSha256, review.sourceSha256);
  assert.equal(stricter.answer.decision, "inconclusive");
  assert.deepEqual(stricter.answer.series[0].highWithQueue, [{ ...serverRun, peakWaiting: 3 }]);
  assert.deepEqual(stricter.answer.series[1], review.answer.series[1]);
  const outside = await client.callTool({
    name: pool, arguments: { ...window, project: "other-shop", reviewAtPercent: 85 },
  });
  assert.equal(outside.isError, true);
  assert.equal(outside.structuredContent, undefined);
  assert(!JSON.stringify(outside).includes("other-shop"));
  console.log("Billing review passed. 221 misses by one, 220 meets the floor. Client pressure at 85%, inconclusive at 86%.");
} finally {
  await client.close();
  await rm(cwd, { recursive: true, force: true });
}
