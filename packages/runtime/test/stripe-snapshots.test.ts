import { describe,it,expect } from "vitest";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { CallToolResultSchema } from "@modelcontextprotocol/sdk/types.js";
import { buildRegistry,type Catalog } from "../src/registry.js";
import { createLocalServer } from "../src/server.js";
import { qualifiedTools } from "../src/qualified.js";
import { createStripeSnapshotCandidates } from "../src/candidates/stripe-snapshots.js";
const tools=createStripeSnapshotCandidates(()=>new Date("2026-01-01T00:00:00Z"));
const price="stripe_price_migration_snapshot",balance="stripe_balance_reconciliation_snapshot";
const priceInput={cutover:200,asOf:300,oldPriceId:"old",target:{priceId:"new",currency:"usd",unitAmountMinor:100},items:[{id:"a",beforePriceId:"old",currentPriceId:"new",invoice:null}]};
const balanceInput={windowStart:100,windowEnd:200,basis:"normalized_total_ledger",currencies:[{currency:"usd",state:"complete",openingMinor:100,closingMinor:180,entries:[{id:"p",at:110,kind:"payment",grossMinor:100,feeMinor:20,netMinor:80}]}]};
async function clientTest(fn:(client:Client)=>Promise<void>){
  const catalog:Catalog={schemaVersion:1,tools:tools.map(t=>({id:t.id,status:"qualified",contractVersion:"hugr/1",mcpName:t.descriptor.name,evidence:"evidence/synthetic-test-only.md"})),designs:[],unresolvedRefactorNames:[]};
  const server=createLocalServer(buildRegistry(catalog,tools));
  const client=new Client({name:"stripe-snapshot-test",version:"0.1.0"});
  const [ct,st]=InMemoryTransport.createLinkedPair();
  try{await server.connect(st);await client.connect(ct);await fn(client);}
  finally{await client.close();await server.close();}
}
const call=async(client:Client,name:string,args:Record<string,unknown>)=>CallToolResultSchema.parse(await client.callTool({name,arguments:args}));
describe("offline Stripe snapshot MCP candidates",()=>{
  it("registers the reviewed offline names, not legacy live names",()=>{
    for(const t of tools){
      const actual=qualifiedTools.find(q=>q.id===t.id);
      expect(actual?.descriptor.name).toBe(t.descriptor.name);
      expect(actual?.descriptor.annotations).toMatchObject({openWorldHint:false,readOnlyHint:true,destructiveHint:false});
    }
    expect(qualifiedTools.some(t=>["stripe_price_migration_verifier","stripe_balance_fund_flow_reconciliation"].includes(t.descriptor.name))).toBe(false);
  });
  it("discovers both strict, local read-only tools and checks price migration",async()=>{
    await clientTest(async client=>{
      const list=await client.listTools();
      expect(list.tools.map(t=>t.name)).toEqual([balance,price]);
      for(const t of list.tools)expect(t.annotations).toMatchObject({openWorldHint:false,readOnlyHint:true,destructiveHint:false});
      const result=await call(client,price,priceInput);
      expect(result.isError).not.toBe(true);
      expect(result.structuredContent).toMatchObject({tool:price,decision:{score:100,confidence:1},findings:{counts:{invoiceComparable:0}}});
    });
  });
  it("reconciles supplied net postings through the official client",async()=>{
    await clientTest(async client=>{
      const result=await call(client,balance,balanceInput);
      expect(result.isError).not.toBe(true);
      expect(result.structuredContent).toMatchObject({tool:balance,decision:{score:100},findings:{currencies:[{residualMinor:0,observedNetMinor:80}]}});
      const text=result.content[0];if(text?.type!=="text")throw Error("missing fallback");
      expect(JSON.parse(text.text)).toEqual(result.structuredContent);
    });
  });
  it("rejects extra credential or provider fields, and does not echo them",async()=>{
    await clientTest(async client=>{
      const result=await call(client,price,{...priceInput,apiKey:"synthetic-secret"});
      expect(result).toMatchObject({isError:true,content:[{type:"text",text:'{"error":"invalid_arguments"}'}]});
      expect(JSON.stringify(result)).not.toContain("synthetic-secret");
    });
  });
  it("does not publish fake scores with insufficient evidence",async()=>{
    await clientTest(async client=>{
      for(const [name,args] of [[price,{...priceInput,items:[{...priceInput.items[0],beforePriceId:null}]}],[balance,{...balanceInput,currencies:[{...balanceInput.currencies[0],state:"partial"}]}]] as const){
        expect(await call(client,name,args)).toMatchObject({isError:true,content:[{type:"text",text:'{"error":"insufficient_evidence"}'},{type:"text",text:expect.any(String)}],structuredContent:{protocol:"hugr/unscored/1",error:"insufficient_evidence"}});
      }
    });
  });
});
