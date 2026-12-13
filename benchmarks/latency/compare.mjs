// Measure consumer time through a graded decision with one new stdio process per trial.
// The raw client uses an independent expansion oracle for these small fixtures only.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { mkdtemp, writeFile, rm } from "node:fs/promises";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import { createHash } from "node:crypto";
import { cases } from "./cases.mjs";
const require = createRequire(new URL("../../packages/runtime/package.json", import.meta.url));
const { Client } = require("@modelcontextprotocol/sdk/client/index.js");
const { StdioClientTransport } = require("@modelcontextprotocol/sdk/client/stdio.js");

function fromRows({data,query}) {
  const rows = start => new Map(data.histograms.filter(h => h.start === start).map(h => [h.route,h.durationsMs]));
  const base = rows(query.start), now = rows(query.split);
  const keys = [...base.keys()];
  if (data.coverage !== "complete" || keys.some(k => !now.has(k))) return null;
  const p95 = samples => samples.sort((a,b) => a-b)[Math.ceil(19*samples.length/20)-1];
  // Materialize an equally weighted population. Only works on small, bounded cohorts.
  function adjust(replace) {
    const sets = keys.map(k => (k === replace ? base : now).get(k));
    let factor = 1;
    while (sets.some(s => factor % s.length)) {
      if (++factor > 1000) throw Error("Expansion too large");
    }
    return p95(sets.flatMap((s,i) => Array(factor / s.length * base.get(keys[i]).length).fill(s).flat()));
  }
  const baseline = p95([...base.values()].flat()), recent = p95([...now.values()].flat()), fixed = adjust();
  const restored = fixed > baseline ? Object.fromEntries(keys.map(k => [k,adjust(k)])) : {};
  return {baseline,recent,fixed,restored};
}

function fromReport({findings:{answer}}) {
  if (["partial","missing_pair"].includes(answer.state)) return null;
  assert.equal(answer.state,"compared");
  const {baselineP95Ms:baseline,recentP95Ms:recent,reweightedP95Ms:fixed} = answer.exact;
  const restored = Object.fromEntries((answer.routeScenarios ?? []).map(s => [s.route,s.modeledP95Ms]));
  return {baseline,recent,fixed,restored};
}

const launcher = resolve(process.argv[2]);
const model = process.argv[3] === "--model" ? await import("./model.mjs") : null;
if (process.argv.length !== (model ? 4 : 3)) throw Error("Expected launcher and optional --model");
const raw = fileURLToPath(new URL("raw.mjs",import.meta.url));
const dir = await mkdtemp(join(tmpdir(),"latency-"));
const file = join(dir,"selection.json");
const results = [];
const task = "Report baseline, recent and baseline-weighted recent nearest-rank p95 in ms. If the weighted p95 rose, model replacing each original route with its baseline distribution separately. With incomplete coverage or an unpaired baseline route, abstain.";
async function trial(arm, {id,expected,query}) {
  const start = performance.now();
  const client = new Client({name:"timing-study",version:"1"});
  const args = arm === "raw" ? [raw,file] : [launcher,file];
  try {
    await client.connect(new StdioClientTransport({command:process.execPath,args,cwd:dir,env:{PATH:"",HOME:dir}}));
    const {tools} = await client.listTools();
    assert.equal(tools.length,1);
    const name = tools[0].name;
    assert.equal(name,arm === "raw" ? "list_timings" : "sentry_latency_mix");
    const ready = performance.now();
    if (model) {
      const score = await model.evaluate(client,tools[0],query,task,expected);
      const totalMs = Math.round(performance.now()-start);
      console.log(JSON.stringify({id,arm,...score,totalMs}));
      return;
    }
    const request = {name,arguments:query};
    const r = await client.callTool(request);
    assert(!r.isError);
    const answer = arm === "raw" ? fromRows(r.structuredContent) : fromReport(r.structuredContent);
    const end = performance.now();
    assert.deepEqual(answer,expected,id + " " + arm);
    const packet = JSON.stringify({task,instructions:client.getInstructions(),tools,request,result:r.structuredContent,answer});
    const sha256 = createHash("sha256").update(packet).digest("hex");
    results.push({id,arm,answer,sha256,bytes:Buffer.byteLength(packet),
      startupMs:Math.round(ready-start),totalMs:Math.round(end-start)});
    if (process.env.TIMING_PACKETS) await writeFile(join(process.env.TIMING_PACKETS,id+"-"+arm+".json"),packet);
  } finally { await client.close(); }
}
try {
  for (const [i,c] of cases.entries()) {
    await writeFile(file,JSON.stringify(c.config),{mode:0o600});
    for (const arm of i%2 ? ["hugr","raw"] : ["raw","hugr"]) await trial(arm,c);
  }
  if (!model) console.log(JSON.stringify(results,null,2));
} finally { await rm(dir,{recursive:true,force:true}); }
