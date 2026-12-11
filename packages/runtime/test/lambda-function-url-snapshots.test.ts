import {describe,it,expect} from "vitest";
import {fileURLToPath} from "node:url";
import {withSnapshotClient,callSnapshot,productionEntry,verifySnapshotTextParity,type SnapshotCase} from "./offline-snapshot-harness.js";
const fixture=fileURLToPath(new URL("./lambda-function-url-fixture-server.ts",import.meta.url));
const allow={alias:"allow",principal:"wildcard",action:"invoke_function_url",conditionKind:"function_url_auth_type_none",effect:"allow"};
const invokeAllow={alias:"invoke",principal:"wildcard",action:"invoke_function",conditionKind:"invoked_via_function_url",effect:"allow"};
const base={scopeAlias:"fixture",capturedAt:500,selectionState:"complete"};
const cases:SnapshotCase[]=[{
  name:"aws_lambda_function_url_posture_snapshot",
  args:{...base,functions:[
    {functionAlias:"public",authType:"NONE",policyState:"complete",statements:[allow,invokeAllow]},
    {functionAlias:"iam",authType:"AWS_IAM",policyState:"complete",statements:[]},
    {functionAlias:"closed",authType:"NONE",policyState:"complete",statements:[]},
    {functionAlias:"denied",authType:"NONE",policyState:"complete",statements:[allow,invokeAllow,{...invokeAllow,alias:"deny",effect:"deny"}]},
  ]},
  expected:{decision:{score:25,verdict:"public_function_url_invocation_supported"},findings:{counts:{selected:4,publicInvokeSupported:1,publicAllowOverriddenByDeny:1,iamAuthenticated:1,noPublicAllowObserved:1}}},
}];
describe("Lambda Function URL candidate through actual MCP stdio",()=>{
  it("preserves canonical evidence in JSON and Summary modes",async()=>{
    await verifySnapshotTextParity(fixture,cases,"HUGR_LAMBDA_FUNCTION_URL_STDIO");
  });
  it("rejects unsupported fields without echoing supplied data",async()=>{
    await withSnapshotClient(fixture,["summary"],async client=>{
      const bad=await callSnapshot(client,cases[0]!.name,{...cases[0]!.args,rawPolicy:"synthetic-sensitive-value"});
      expect(bad).toMatchObject({isError:true,content:[{type:"text",text:'{"error":"invalid_arguments"}'}]});
      expect(JSON.stringify(bad)).not.toContain("synthetic-sensitive-value");
    });
  });
  it("retains valid unscored evidence over stdio without inventing a score",async()=>{
    await withSnapshotClient(fixture,["summary"],async client=>{
      const args={...base,functions:[{functionAlias:"unknown",authType:"unknown",policyState:"unavailable",statements:[]}]};
      const result=await callSnapshot(client,cases[0]!.name,args);
      expect(result).toMatchObject({isError:true,content:[{type:"text",text:'{"error":"insufficient_evidence"}'},{type:"text",text:expect.any(String)}],structuredContent:{protocol:"hugr/unscored/1",error:"insufficient_evidence"}});
      expect(result.structuredContent).not.toHaveProperty("decision.score");
    });
  });
  it("exposes the qualified snapshot while keeping the legacy name out of production",async()=>{
    await withSnapshotClient(productionEntry,[],async client=>{
      const names=(await client.listTools()).tools.map(t=>t.name);
      expect(names).toContain(cases[0]!.name);
      const result=await callSnapshot(client,cases[0]!.name,cases[0]!.args);
      expect(result.isError).not.toBe(true);
      expect(result.structuredContent).toMatchObject({tool:cases[0]!.name});
      expect(names).not.toContain("aws_lambda_function_url_exposure");
      expect(await callSnapshot(client,"aws_lambda_function_url_exposure",{})).toMatchObject({isError:true,content:[{type:"text",text:'{"error":"unknown_tool"}'}]});
      expect(names).toContain("aws_lambda_provisioned_allocation_snapshot");
    });
  });
});
