import { describe,it,expect } from "vitest";
import { fileURLToPath } from "node:url";
import { withSnapshotClient,callSnapshot,productionEntry,verifySnapshotTextParity,type SnapshotCase } from "./offline-snapshot-harness.js";
const capacity="aws_lambda_reserved_capacity_snapshot",provision="aws_lambda_provisioned_allocation_snapshot",functionUrl="aws_lambda_function_url_posture_snapshot";
const fixture=fileURLToPath(new URL("./lambda-snapshot-fixture-server.ts",import.meta.url));
const capacityInput={scopeAlias:"sample",capturedAt:500,inventoryState:"complete",allocationBasis:"reserved_only_partition",quota:1000,reportedUnreserved:700,functions:[
  {alias:"a",state:"reserved",reservedUnits:100},{alias:"b",state:"reserved",reservedUnits:200},{alias:"c",state:"not_configured",reservedUnits:null},
]};
const provisionInput={functionAlias:"sample",capturedAt:500,functionState:"active",updateState:"successful",sampleState:"complete",allocations:[
  {alias:"a",requested:5,allocated:5},{alias:"b",requested:10,allocated:7},{alias:"c",requested:0,allocated:0},
]};
const cases:SnapshotCase[]=[
  {name:capacity,args:capacityInput,expected:{decision:{score:100,confidence:1,verdict:"observed_budget_reconciles"},findings:{observedReservedUnits:300,reconciliationResidual:0}}},
  {name:provision,args:provisionInput,expected:{decision:{score:50,confidence:1},findings:{observedRequestedUnits:15,observedAllocatedUnits:12}}},
  {name:functionUrl,args:{scopeAlias:"sample",capturedAt:500,selectionState:"complete",functions:[
    {functionAlias:"public",authType:"NONE",policyState:"complete",statements:[
      {alias:"public-url",principal:"wildcard",action:"invoke_function_url",conditionKind:"function_url_auth_type_none",effect:"allow"},
      {alias:"public-invoke",principal:"wildcard",action:"invoke_function",conditionKind:"invoked_via_function_url",effect:"allow"},
    ]},
    {functionAlias:"iam",authType:"AWS_IAM",policyState:"complete",statements:[]},
    {functionAlias:"closed",authType:"NONE",policyState:"complete",statements:[]},
    {functionAlias:"denied",authType:"NONE",policyState:"complete",statements:[
      {alias:"denied-url",principal:"wildcard",action:"invoke_function_url",conditionKind:"function_url_auth_type_none",effect:"allow"},
      {alias:"denied-invoke",principal:"wildcard",action:"invoke_function",conditionKind:"invoked_via_function_url",effect:"allow"},
      {alias:"deny-invoke",principal:"wildcard",action:"invoke_function",conditionKind:"invoked_via_function_url",effect:"deny"},
    ]},
  ]},expected:{decision:{score:25,confidence:1,verdict:"public_function_url_invocation_supported"},findings:{counts:{selected:4,publicInvokeSupported:1,publicAllowOverriddenByDeny:1,iamAuthenticated:1,noPublicAllowObserved:1}}}},
];
describe("Lambda staged offline snapshots",()=>{
  it("preserves canonical evidence through real stdio in both text modes",async()=>{
    await verifySnapshotTextParity(fixture,cases,"HUGR_LAMBDA_STDIO_BENCHMARK");
  });
  it("rejects unsupported provider fields and unscorable observations",async()=>{
    await withSnapshotClient(fixture,["summary"],async client=>{
      const bad=await callSnapshot(client,capacity,{...capacityInput,credential:"synthetic-private-detail"});
      expect(bad).toMatchObject({isError:true,content:[{type:"text",text:'{"error":"invalid_arguments"}'}]});
      expect(JSON.stringify(bad)).not.toContain("synthetic-private-detail");
      expect(await callSnapshot(client,capacity,{...capacityInput,functions:[{alias:"a",state:"unknown",reservedUnits:null}]})).toMatchObject({isError:true,content:[{type:"text",text:'{"error":"insufficient_evidence"}'},{type:"text",text:expect.any(String)}],structuredContent:{protocol:"hugr/unscored/1",error:"insufficient_evidence"}});
      expect(await callSnapshot(client,provision,{...provisionInput,allocations:[{alias:"a",requested:0,allocated:0}]})).toMatchObject({isError:true,content:[{type:"text",text:'{"error":"insufficient_evidence"}'},{type:"text",text:expect.any(String)}],structuredContent:{protocol:"hugr/unscored/1",error:"insufficient_evidence"}});
    });
  });
  it("invokes the reviewed offline Lambda tools through production",async()=>{
    await withSnapshotClient(productionEntry,[],async client=>{
      const names=(await client.listTools()).tools.map(t=>t.name);
      for(const t of cases){
        expect(names).toContain(t.name);
        const result=await callSnapshot(client,t.name,t.args);
        expect(result.isError).not.toBe(true);
        expect(result.structuredContent).toMatchObject({tool:t.name,...t.expected});
      }
      for(const name of ["aws_lambda_concurrency_capacity_planner","aws_lambda_function_health_snapshot","aws_rds_db_cost_optimizer"]){
        expect(names).not.toContain(name);
        expect(await callSnapshot(client,name,{})).toMatchObject({isError:true,content:[{type:"text",text:'{"error":"unknown_tool"}'}]});
      }
      expect(names).toContain("aws_rds_cost_review_snapshot");
    });
  });
});
