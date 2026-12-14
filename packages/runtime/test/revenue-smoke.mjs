// Exercise all four opt-in queries through the extracted, dependency-free launcher.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtemp, writeFile, rm } from "node:fs/promises";
import { join, isAbsolute } from "node:path";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { config, actions } from "./revenue-fixtures.mjs";

const names={
  "REV-10":"investigate_dispute_refund_review",
  "REV-01":"investigate_card_decline_recovery",
  "REV-06":"investigate_billing_entitlement_migration",
  "REV-04":"investigate_warning_loss_concentration",
};
const expectedReads={"REV-10":4,"REV-01":9,"REV-06":7,"REV-04":8};
const launcher=process.argv[2]??fileURLToPath(new URL("../bin/local-decisions.mjs",import.meta.url));
assert(isAbsolute(launcher));
const cwd=await mkdtemp(join(tmpdir(),"revenue consumer "));
const clean={PATH:"",HOME:cwd};
try{
  for(const [candidate,name] of Object.entries(names)){
    const path=join(cwd,candidate+".json");
    await writeFile(path,JSON.stringify(config(candidate)),{flag:"wx",mode:0o600});
    const plan=JSON.parse(execFileSync(process.execPath,[launcher,"--investigation-plan",path],{cwd,env:clean,encoding:"utf8",timeout:15000}));
    assert.equal(plan.providerAccess,"not_checked");
    assert.deepEqual(plan.questions.map(q=>q.name),[name]);
    const client=new Client({name:"revenue-extracted-smoke",version:"1"});
    const transport=new StdioClientTransport({
      command:process.execPath,cwd,stderr:"pipe",
      args:["--import",new URL("./revenue-preload.mjs",import.meta.url).href,launcher,"--investigate",path],
      env:{...clean,STRIPE_SECRET_KEY:"synthetic_read_only",HUGR_REVENUE_TEST_CANDIDATE:candidate},
    });
    let logs="";transport.stderr.on("data",chunk=>{logs+=chunk});
    try{
      await client.connect(transport);
      const list=await client.listTools();
      assert.deepEqual(list.tools.map(t=>t.name),[name]);
      assert.equal(list.tools[0].annotations.readOnlyHint,true);
      const report=await client.callTool({name,arguments:{}});
      assert(!report.isError,JSON.stringify(report));
      assert.deepEqual(JSON.parse(report.content[0].text),report.structuredContent);
      const f=report.structuredContent.findings;
      assert.equal(f.candidate,candidate);
      assert.equal(f.answer.state,"observed");
      assert.equal(f.answer.action,actions[candidate]);
      assert.equal(f.coverage,"complete");
      assert.equal(f.causality,"not_established");
      assert.equal(f.evidence.readCount,expectedReads[candidate]);
      assert.equal(f.evidence.accountVerified,true);
      assert(!JSON.stringify(report).includes("synthetic_read_only"));
      assert(!JSON.stringify(report).includes("acct_TEST"));
      const invalid=await client.callTool({name,arguments:{accountId:"acct_OTHER"}});
      assert.equal(invalid.isError,true);
      assert.equal(JSON.parse(invalid.content[0].text).error,"invalid_arguments");
      assert.equal(logs,"");
    }finally{await client.close()}
  }
  console.log(JSON.stringify({revenueCandidates:4,passed:4,packagedLauncher:process.argv[2]!==undefined,hostScopeLocked:true,mockProvider:true}));
}finally{await rm(cwd,{recursive:true,force:true})}
