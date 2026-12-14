// Compare the desktop demo with the same launcher and case shipped on GitHub.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import { tmpdir } from "node:os";
import { mkdtemp, rm } from "node:fs/promises";
const require = createRequire(new URL("../packages/runtime/package.json",import.meta.url));
const { Client } = require("@modelcontextprotocol/sdk/client/index.js");
const { StdioClientTransport } = require("@modelcontextprotocol/sdk/client/stdio.js");
const cwd = await mkdtemp(resolve(tmpdir(),"hugr-consumer-"));
const base = resolve(process.argv[2]);
const path = resolve(base,"investigation.json");
async function capture(args) {
  const client = new Client({name:"hugr-demo",version:"1"});
  try {
    await client.connect(new StdioClientTransport({command:process.execPath,args,cwd,env:{HOME:cwd,PATH:""}}));
    const {tools} = await client.listTools();
    assert.equal(tools.length,6);
    const result = {};
    let monitorHash;
    for (const {name} of tools) {
      const reply = await client.callTool({name,arguments:{detail:"evidence"}});
      assert(!reply.isError);
      const { findings } = reply.structuredContent;
      assert.equal(findings.synthetic,true);
      assert.equal(findings.causality,"not_established");
      // The Cloudflare snapshot digest includes collection time. Check it across
      // tools in this process and omit it from the public replay across launches.
      for (const row of findings.evidence) {
        assert.match(row.sourceSha256,/^[a-f0-9]{64}$/);
        if (row.source === "cloudflare/incident_triage") {
          monitorHash ??= row.sourceSha256;
          assert.equal(row.sourceSha256, monitorHash);
          delete row.sourceSha256;
        }
      }
      result[name] = findings;
    }
    return result;
  } finally { await client.close(); }
}
try {
  const expected = await capture([resolve(base,"bin/hugr-mcp.mjs"),"--investigate",path]);
  for (const args of [[],[""],[path]]) assert.deepEqual(await capture([resolve(base,"start.mjs"),...args]),expected);
  console.log(JSON.stringify(expected,null,2));
} finally { await rm(cwd,{recursive:true,force:true}); }
