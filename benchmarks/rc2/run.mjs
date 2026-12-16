import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { isDeepStrictEqual } from "node:util";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { cases, now, scope, rolling } from "./cases.mjs";
import { stripe, hugr } from "./consumers.mjs";

const local = name => fileURLToPath(new URL(name, import.meta.url));
const hash = value => createHash("sha256").update(JSON.stringify(value)).digest("hex");
const tool = { stripe: "list_subscriptions", hugr: "stripe_cancellation_cohorts" };
async function measure(arm, options, source) {
  const cwd = await mkdtemp(join(tmpdir(), "cohort-"));
  const config = join(cwd, "selection.json");
  const args = arm === "stripe"
    ? [local("./node_modules/@stripe/mcp/dist/index.js"), "--tools=subscriptions.read"]
    : [local("../../packages/runtime/bin/local-decisions.mjs"), "--providers", config];
  const client = new Client({ name: "cohort-comparison", version: "1" });
  const transport = new StdioClientTransport({
    command: process.execPath, cwd, stderr: "pipe",
    args: ["--import", new URL("./api.mjs", import.meta.url).href, ...args],
    env: { PATH: "", HOME: cwd, STRIPE_SECRET_KEY: "synthetic" },
  });
  let stderr = "";
  transport.stderr.on("data", data => { stderr += data; });
  const calls = [];
  let actual;
  try {
    await writeFile(config, JSON.stringify({ version: 1, bindScope: true,
      sources: [{ id: "stripe/cancellation_spike_analysis", options }] }), { mode: 0o600 });
    await writeFile(join(cwd, "source.json"), JSON.stringify(source));
    try {
      await client.connect(transport);
    } catch (err) {
      const reason = stderr.match(/failed to start \(stripe\/cancellation_spike_analysis (invalid_observation|access_denied)\)/);
      if (arm !== "hugr" || !reason) throw Error(stderr, { cause: err });
      actual = { decision: "withhold", reason: reason[1] };
    }
    if (!actual) {
      const { tools } = await client.listTools();
      assert.deepEqual(tools.map(t => t.name), [tool[arm]]);
      const call = async params => {
        const reply = await client.callTool({ name: tool[arm], arguments: params });
        assert(!reply.isError);
        assert.equal(reply.content.length, 1);
        const text = reply.content[0].text;
        calls.push({ params, bytes: Buffer.byteLength(text), sha256: hash(text) });
        const result = JSON.parse(text);
        if (arm === "hugr") assert.deepEqual(result, reply.structuredContent);
        return result;
      };
      actual = await (arm === "stripe" ? stripe : hugr)(call, options, now);
    }
    const reads = (await readFile(join(cwd, "reads.jsonl"), "utf8")).trim().split("\n").map(s => JSON.parse(s));
    assert(reads.length && reads.every(read => !read.unexpected));
    const { reason, ...answer } = actual;
    return { answer, reason, calls, reads };
  } finally {
    await client.close();
    await rm(cwd, { recursive: true, force: true });
  }
}

const results = [];
for (const { id, rows, denied = false, threshold = rolling.thresholdBps, expected } of cases) {
  const options = { ...scope, rolling: { ...rolling, thresholdBps: threshold } };
  const source = { now, rows, denied };
  const result = { id, count: rows.length, threshold, sourceSha256: hash(source), expected };
  for (const arm of ["stripe", "hugr"]) {
    const m = await measure(arm, options, source);
    const grade = isDeepStrictEqual(m.answer, expected) ? "correct"
      : m.answer.decision === "withhold" ? "unanswered" : "incorrect";
    result[arm] = { grade, ...m };
    console.log(id, arm, grade, m.reason ?? m.answer.decision, m.reads.length);
  }
  results.push(result);
}
// The paired hidden tails really are indistinguishable to this consumer.
const [a, b] = results.filter(r => r.id.startsWith("hidden-tail-"));
assert.deepEqual(a.stripe.calls, b.stripe.calls);
assert.notEqual(a.expected.decision, b.expected.decision);
for (const arm of ["stripe", "hugr"]) {
  const valid = results.filter(r => r.expected.decision !== "withhold");
  const controls = results.filter(r => r.expected.decision === "withhold");
  const calls = results.flatMap(r => r[arm].calls);
  console.log(arm, {
    validCorrect: valid.filter(r => r[arm].grade === "correct").length,
    controlsCorrect: controls.filter(r => r[arm].grade === "correct").length,
    calls: calls.length, reads: results.flatMap(r => r[arm].reads).length,
    textBytes: calls.reduce((sum, call) => sum + call.bytes, 0),
  });
}
const receipt = JSON.stringify(results, null, 2) + "\n";
if (process.argv[2] === "--record") await writeFile(local("./receipt.json"), receipt);
else assert.equal(receipt, await readFile(local("./receipt.json"), "utf8"));
