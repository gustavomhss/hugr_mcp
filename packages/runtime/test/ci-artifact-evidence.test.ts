import { createHash } from "node:crypto";
import { mkdtemp, readFile, writeFile, rm, symlink, truncate } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { expect, it } from "vitest";
import { createCiArtifactEvidenceTool, CI_ARTIFACT_NAME } from "../src/candidates/ci-artifact-evidence.js";
import { errorResult } from "../src/registry.js";
import { qualifiedTools } from "../src/qualified.js";

const bytes = Buffer.from("synthetic ZIP transport bytes; never executed");
const archiveDigest = "sha256:" + createHash("sha256").update(bytes).digest("hex");
const headSha = "1".repeat(40), secret = "SYNTHETIC_PRIVATE_RESPONSE_TOKEN";
const selection = { version: 1, repositoryId: 101, workflowId: 102, runId: 103, runAttempt: 1,
  headSha, branch: "main", artifactId: 104, archiveDigest };
const run = { id: 103, workflow_id: 102, run_attempt: 1, head_sha: headSha, head_branch: "main",
  event: "push", status: "completed", conclusion: "success", repository: { id: 101 }, head_repository: { id: 101 }, private: secret };
const row = { id: 104, size_in_bytes: bytes.length, expired: false, digest: archiveDigest,
  workflow_run: { id: 103, repository_id: 101, head_repository_id: 101, head_branch: "main", head_sha: headSha }, url: secret };
const list = { total_count: 1, artifacts: [row] };
const signal = () => new AbortController().signal;
async function fixture<T>(fn: (x: { paths: [string,string,string,string]; tool: ReturnType<typeof createCiArtifactEvidenceTool>; set: (a?:unknown,b?:unknown,c?:unknown,d?:Buffer|null)=>Promise<void> }) => Promise<T>) {
  const dir = await mkdtemp(join(tmpdir(), "hugr-ci-artifact-"));
  const paths = ["receipt.json","run.json","artifacts.json","selected.zip"].map(p=>join(dir,p)) as [string,string,string,string];
  const tool = createCiArtifactEvidenceTool({ scopeAlias: "fixture", receiptPath: paths[0], runPath: paths[1], artifactListPath: paths[2], archivePath: paths[3] });
  try {
    return await fn({ paths, tool, set: async (a=selection,b=run,c=list,d=bytes) => {
      await Promise.all([writeFile(paths[0],JSON.stringify(a)),writeFile(paths[1],JSON.stringify(b)),writeFile(paths[2],JSON.stringify(c)),
        d === null ? rm(paths[3],{force:true}) : writeFile(paths[3],d)]);
    } });
  } finally { await rm(dir,{recursive:true,force:true}); }
}
it("requires matching selected archive, run, artifact and exact local bytes", async()=>fixture(async({set,tool,paths})=>{
  await set();
  const result = await tool.invoke({},signal());
  expect(result.structuredContent).toMatchObject({protocol:"hugr/observation/1",tool:CI_ARTIFACT_NAME,findings:{
    receiptSource:"observed",runSource:"observed",artifactListSource:"observed",archiveSource:"observed",
    runRelation:"first_push_success",artifactRelation:"digest_match",archiveRelation:"digest_match",
    verdict:"consistent_first_attempt_archive",deploymentOutcome:"not_established",requiredChecks:"not_verified",
    list:{total:1,listed:1,complete:true},archive:{bytes:bytes.length,digest:archiveDigest},
  }});
  expect(JSON.stringify(result)).not.toContain(secret);
  for(const p of paths) expect(JSON.stringify(result)).not.toContain(p);
  await set(selection,run,{...list,artifacts:[{...row,expired:true}]});
  expect(await tool.invoke({},signal())).toMatchObject({structuredContent:{findings:{artifact:{expired:true},verdict:"consistent_first_attempt_archive"}}});
}));
it("preserves partial-page evidence when the exact selected row is present",async()=>fixture(async({set,tool})=>{
  await set(selection,run,{total_count:2,artifacts:[row]});
  expect(await tool.invoke({},signal())).toMatchObject({structuredContent:{findings:{list:{total:2,listed:1,complete:false},artifactRelation:"digest_match",verdict:"consistent_first_attempt_archive"}}});
}));
it.each([
  [{...run,status:"in_progress",conclusion:null},"not_completed"],
  [{...run,conclusion:"failure"},"not_success"],
  [{...run,conclusion:"skipped"},"not_success"],
  [{...run,head_repository:null},"unknown"],
] as const)("does not promote non-green or incomplete run %j",async(observed,state)=>fixture(async({set,tool})=>{
  await set(selection,observed);
  expect(await tool.invoke({},signal())).toMatchObject({structuredContent:{findings:{runRelation:state,verdict:"not_established",artifactRelation:"digest_match"}}});
}));
it("does not identify artifacts with a specific rerun attempt from run-wide metadata",async()=>fixture(async({set,tool})=>{
  await set({...selection,runAttempt:2},{...run,run_attempt:2});
  expect(await tool.invoke({},signal())).toMatchObject({structuredContent:{findings:{runRelation:"attempt_unverified",verdict:"not_established"}}});
}));
it.each([
  {...run,id:99},{...run,workflow_id:99},{...run,head_sha:"2".repeat(40)},{...run,head_branch:"other"},
  {...run,event:"pull_request"},{...run,head_repository:{id:99}},{...run,repository:{id:99}},{...run,run_attempt:2},
])("rejects mismatched run identity %j",async observed=>fixture(async({set,tool})=>{
  await set(selection,observed);
  expect(await tool.invoke({},signal())).toMatchObject({structuredContent:{findings:{runRelation:"scope_mismatch",verdict:"inconsistent_evidence"}}});
}));
it("differentiates incomplete pages, complete absence, duplicate IDs and contradictory counts",async()=>fixture(async({set,tool})=>{
  for (const [p,state,source] of [
    [{total_count:10,artifacts:[]},"partial_page","observed"],
    [{total_count:0,artifacts:[]},"not_listed","observed"],
    [{total_count:2,artifacts:[row,row]},"unknown","invalid"],
    [{total_count:0,artifacts:[row]},"unknown","invalid"],
    [{total_count:101,artifacts:Array.from({length:101},(_,i)=>({id:i+1}))},"unknown","invalid"],
  ] as const){
    await set(selection,run,p);
    expect(await tool.invoke({},signal())).toMatchObject({structuredContent:{findings:{artifactListSource:source,artifactRelation:state,verdict:"not_established"}}});
  }
}));
it("preserves observed artifact evidence but refuses absent identity/digest and mismatches",async()=>fixture(async({set,tool})=>{
  for(const [selected,state,verdict] of [
    [{...row,workflow_run:null},"identity_unavailable","not_established"],
    [{...row,digest:null},"digest_unavailable","not_established"],
    [{...row,workflow_run:{...row.workflow_run,id:99}},"identity_mismatch","inconsistent_evidence"],
    [{...row,digest:"sha256:"+"2".repeat(64)},"digest_mismatch","inconsistent_evidence"],
  ] as const){
    await set(selection,run,{total_count:1,artifacts:[selected]});
    expect(await tool.invoke({},signal())).toMatchObject({structuredContent:{findings:{artifactRelation:state,verdict}}});
  }
}));
it("checks exact byte size and digest independently and reports a missing archive",async()=>fixture(async({set,tool})=>{
  await set(selection,run,list,Buffer.from("different bytes"));
  expect(await tool.invoke({},signal())).toMatchObject({structuredContent:{findings:{archiveRelation:"digest_mismatch",verdict:"inconsistent_evidence"}}});
  await set(selection,run,{...list,artifacts:[{...row,size_in_bytes:99}]});
  expect(await tool.invoke({},signal())).toMatchObject({structuredContent:{findings:{archiveRelation:"size_mismatch",verdict:"inconsistent_evidence"}}});
  await set(selection,run,list,null);
  expect(await tool.invoke({},signal())).toMatchObject({structuredContent:{findings:{archiveSource:"unavailable",archiveRelation:"unknown",verdict:"not_established"}}});
}));
it("preserves the remaining sources on malformed or unavailable local evidence",async()=>fixture(async({set,tool,paths})=>{
  await set();
  await writeFile(paths[1],"{");
  expect(await tool.invoke({},signal())).toMatchObject({structuredContent:{findings:{runSource:"invalid",artifactRelation:"digest_match",archiveRelation:"digest_match",verdict:"not_established"}}});
  await rm(paths[2]); await symlink(paths[0],paths[2]);
  expect(await tool.invoke({},signal())).toMatchObject({structuredContent:{findings:{artifactListSource:"unavailable"}}});
  await truncate(paths[3],16*1024*1024+1);
  expect(await tool.invoke({},signal())).toMatchObject({structuredContent:{findings:{archiveSource:"too_large"}}});
  expect(await tool.invoke({path:secret},signal())).toEqual(errorResult("invalid_arguments"));
  expect(await tool.invoke({},AbortSignal.abort())).toEqual(errorResult("cancelled"));
}));
it("checks the captured public REST field shapes without fabricating a retained ZIP",async()=>fixture(async({set,tool})=>{
  const witness=JSON.parse(await readFile(new URL("./fixtures/ci-artifact-public-run.json",import.meta.url),"utf8"));
  await set(witness.receipt,witness.run,witness.list,null);
  expect(await tool.invoke({},signal())).toMatchObject({structuredContent:{findings:{
    runRelation:"first_push_success",artifactRelation:"digest_match",archiveRelation:"unknown",
    list:{total:3,listed:3,complete:true},verdict:"not_established",
    artifact:{id:16687505248,bytes:397958,runId:49139372655},
  }}});
}));
it("uses real MCP stdio with empty input, mode parity and no production registration",async()=>fixture(async({set,paths})=>{
  await set();
  const cwd=fileURLToPath(new URL("..",import.meta.url)), entry=fileURLToPath(new URL("../src/candidates/ci-artifact-evidence-cli.ts",import.meta.url));
  const invoke=async(mode:string)=>{
    const client=new Client({name:"ci-artifact-fixture",version:"0.1.0"});
    const transport=new StdioClientTransport({command:process.execPath,args:["--import","tsx",entry,"fixture",...paths],cwd,stderr:"pipe",env:{HUGR_MCP_TEXT_MODE:mode}});
    try{
      await client.connect(transport);
      expect((await client.listTools()).tools.map(t=>t.name)).toEqual([CI_ARTIFACT_NAME]);
      const result=await client.callTool({name:CI_ARTIFACT_NAME,arguments:{}});
      expect(result).toMatchObject({structuredContent:{protocol:"hugr/observation/1",tool:CI_ARTIFACT_NAME,findings:{verdict:"consistent_first_attempt_archive"}}});
      expect(await client.callTool({name:CI_ARTIFACT_NAME,arguments:{path:secret}})).toEqual(errorResult("invalid_arguments"));
      return result;
    }finally{await client.close();}
  };
  expect(await invoke("summary")).toEqual(await invoke("json"));
  expect(qualifiedTools.some(t=>t.descriptor.name===CI_ARTIFACT_NAME)).toBe(false);
}));
