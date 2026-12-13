// Paired stdio clients. Fixed inputs only. The raw server gives the full case in one read.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { mkdtemp, writeFile, rm } from "node:fs/promises";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import { createHash } from "node:crypto";
import { cases, initialCount } from "./cases.mjs";

const require = createRequire(new URL("../../packages/runtime/package.json",import.meta.url));
const { Client } = require("@modelcontextprotocol/sdk/client/index.js");
const { StdioClientTransport } = require("@modelcontextprotocol/sdk/client/stdio.js");
const instruction = 'Use the supplied tool once with {}. Return only one valid JSON object matching the keys requested, with numbers in the specified units. All windows are half-open unless marked as an inclusive cutoff. When the task requires abstention return only {"abstain":true}.';
const batch = process.argv[3];
const model = ["--model","--scale"].includes(batch) ? await import("../latency/model.mjs") : null;
if (process.argv.length !== (model ? 4 : 3)) throw Error("Expected launcher and optional --model or --scale");
const launcher = resolve(process.argv[2]);
const raw = fileURLToPath(new URL("./raw.mjs",import.meta.url));
const cwd = await mkdtemp(join(tmpdir(),"decisions-")), file = join(cwd,"selection.json");

function extract(r) {
  if (!r) return null;
  switch (r.kind) {
    case "signed_lines": return {positive:r.positiveDeltaMinor,negative:r.negativeDeltaMinor};
    case "release_exposure": return {observed:r.observedErrors,expected:r.expectedErrors,leaders:r.leadingRoutes};
    case "impact_duration": return {duration:r.confirmedSeconds,serviceSeconds:r.serviceSeconds,peak:r.peakServices,
      simultaneous:r.simultaneousSeconds};
    case "bill_scenarios": return {net:r.netDeltaMinor,flat:Object.fromEntries(r.scenarios.map(s=>[s.provider,s.netIfHeldFlatMinor]))};
    case "failure_overlap": return {hit:r.overlappingUnits,attempts:r.overlappingAttempts,both:r.alsoOutside,
      outside:r.outsideOnly,unknown:r.unknownOverlap};
    default: throw Error("Unexpected review");
  }
}
async function trial({id,config,name,answer,task},arm) {
  const start = performance.now();
  const client = new Client({name:"decision-study",version:"1"});
  const args = arm==="raw" ? [raw,file] : [launcher,"--investigate",file];
  try {
    await client.connect(new StdioClientTransport({command:process.execPath,args,cwd,env:{PATH:"",HOME:cwd}}));
    const {tools} = await client.listTools();
    assert.deepEqual(tools.map(t=>t.name),[arm==="raw" ? "read_case" : name]);
    const inputSha256 = createHash("sha256").update(JSON.stringify(config)).digest("hex");
    if (model) {
      const result = await model.evaluate(client,tools[0],{},task,answer,instruction);
      console.log(JSON.stringify({id,arm,inputSha256,...result,totalMs:Math.round(performance.now()-start)}));
      return;
    }
    const response = await client.callTool({name:tools[0].name,arguments:{}});
    assert(!response.isError,id);
    if (arm==="raw") assert.deepEqual(response.structuredContent,config);
    else {
      const f = response.structuredContent.findings;
      assert.equal(f.causality,"not_established");
      assert.equal(f.synthetic,true);
      assert.deepEqual(extract(f.review),answer,id);
    }
  } finally { await client.close(); }
}
try {
  for (const [i,c] of cases.entries()) {
    if (model && (i >= initialCount) !== (batch === "--scale")) continue;
    await writeFile(file,JSON.stringify(c.config),{mode:0o600});
    for (const arm of i%2 ? ["hugr","raw"] : ["raw","hugr"]) await trial(c,arm);
  }
  if (!model) console.log("Verified %d decisions and %d raw inputs over stdio",cases.length,cases.length);
} finally { await rm(cwd,{recursive:true,force:true}); }
