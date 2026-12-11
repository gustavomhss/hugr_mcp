import { describe,it,expect } from "vitest";
import { fileURLToPath } from "node:url";
import { withSnapshotClient,callSnapshot,productionEntry,verifySnapshotTextParity,type SnapshotCase } from "./offline-snapshot-harness.js";
const stripe="stripe_cancellation_rate_snapshot",sentry="sentry_release_error_rate_snapshot",vercel="vercel_canary_check_evidence_snapshot";
const fixture=fileURLToPath(new URL("./operational-review-fixture-server.ts",import.meta.url));
const common={scopeAlias:"sample",comparisonKey:"same",selectionState:"complete",baselineStart:100,baselineEnd:200,recentStart:300,recentEnd:400,minimumPopulation:10,increaseThresholdBasisPoints:100};
const pair=(alias:string,p:number,b:number,r:number)=>({alias,baseline:{state:"complete",population:p,affected:b},recent:{state:"complete",population:p,affected:r}});
const stripeInput={...common,basis:"start_cohort_cancelled_fraction",rows:[pair("a",100,2,3),pair("b",100,2,1)]};
const sentryInput={...common,basis:"request_error_fraction",releaseAlias:"release",releaseAt:250,rows:[pair("a",1000,10,30),pair("b",1000,50,30)]};
const vercelInput={rolloutAlias:"sample",capturedAt:500,stageState:"active",deploymentState:"ready",selectionState:"complete",checks:[{alias:"a",state:"passed"},{alias:"b",state:"pending"},{alias:"c",state:"skipped"}]};
const cases:SnapshotCase[]=[
  {name:stripe,args:stripeInput,expected:{decision:{score:50,confidence:1},findings:{basis:"start_cohort_cancelled_fraction",counts:{comparable:2,increaseAtThreshold:1},rows:[{alias:"a",deltaBasisPoints:100},{alias:"b",deltaBasisPoints:-100}]}}},
  {name:sentry,args:sentryInput,expected:{scope:{release:"release",release_at:250},decision:{score:50,confidence:1},findings:{basis:"request_error_fraction",counts:{comparable:2,increaseAtThreshold:1}}}},
  {name:vercel,args:vercelInput,expected:{decision:{score:33.33,confidence:1,verdict:"checks_not_all_observed_passed"},findings:{counts:{selected:3,passed:1,pending:1,skipped:1}}}},
];
describe("operational review staged offline snapshots",()=>{
  it("preserves canonical evidence for three tools through real stdio in both text modes",async()=>{
    await verifySnapshotTextParity(fixture,cases,"HUGR_OPERATIONAL_REVIEW_STDIO");
  });
  it("rejects unsupported fields and insufficient evidence",async()=>{
    await withSnapshotClient(fixture,["summary"],async client=>{
      const bad=await callSnapshot(client,stripe,{...stripeInput,credential:"synthetic-private-detail"});
      expect(bad).toMatchObject({isError:true,content:[{type:"text",text:'{"error":"invalid_arguments"}'}]});
      expect(JSON.stringify(bad)).not.toContain("synthetic-private-detail");
      expect(await callSnapshot(client,sentry,{...sentryInput,releaseAt:199})).toMatchObject({isError:true,content:[{type:"text",text:'{"error":"invalid_arguments"}'}]});
      expect(await callSnapshot(client,stripe,{...stripeInput,rows:[pair("a",0,0,0)]})).toMatchObject({isError:true,content:[{type:"text",text:'{"error":"insufficient_evidence"}'},{type:"text",text:expect.any(String)}],structuredContent:{protocol:"hugr/unscored/1",error:"insufficient_evidence"}});
      expect(await callSnapshot(client,sentry,{...sentryInput,rows:[{alias:"a",baseline:{state:"unavailable",population:null,affected:null},recent:{state:"complete",population:1000,affected:1}}]})).toMatchObject({isError:true,content:[{type:"text",text:'{"error":"insufficient_evidence"}'},{type:"text",text:expect.any(String)}],structuredContent:{protocol:"hugr/unscored/1",error:"insufficient_evidence"}});
      expect(await callSnapshot(client,vercel,{...vercelInput,checks:[{alias:"a",state:"unknown"}]})).toMatchObject({isError:true,content:[{type:"text",text:'{"error":"insufficient_evidence"}'},{type:"text",text:expect.any(String)}],structuredContent:{protocol:"hugr/unscored/1",error:"insufficient_evidence"}});
    });
  });
  it("invokes the reviewed offline tools without exposing legacy live names",async()=>{
    await withSnapshotClient(productionEntry,[],async client=>{
      const names=(await client.listTools()).tools.map(t=>t.name);
      for(const t of cases){
        expect(names).toContain(t.name);
        const result=await callSnapshot(client,t.name,t.args);
        expect(result.isError).not.toBe(true);
        expect(result.structuredContent).toMatchObject({tool:t.name,...t.expected});
      }
      for(const name of ["stripe_cancellation_spike_analysis","sentry_deploy_regression_report","vercel_canary_health_snapshot","aws_rds_db_cost_optimizer"]){
        expect(names).not.toContain(name);
        expect(await callSnapshot(client,name,{})).toMatchObject({isError:true,content:[{type:"text",text:'{"error":"unknown_tool"}'}]});
      }
      expect(names).toContain("supabase_project_charge_review_snapshot");
    });
  });
});
