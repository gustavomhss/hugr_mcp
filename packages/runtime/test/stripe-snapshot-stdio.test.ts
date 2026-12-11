import { describe,it,expect } from "vitest";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { CallToolResultSchema } from "@modelcontextprotocol/sdk/types.js";
import { fileURLToPath } from "node:url";

const price="stripe_price_migration_snapshot",balance="stripe_balance_reconciliation_snapshot";
const cwd=fileURLToPath(new URL("..",import.meta.url));
const fixture=fileURLToPath(new URL("./stripe-snapshot-fixture-server.ts",import.meta.url));
const production=fileURLToPath(new URL("../src/cli.ts",import.meta.url));
const priceInput={
  cutover:200,asOf:300,oldPriceId:"old",target:{priceId:"new",currency:"usd",unitAmountMinor:120},
  items:[{id:"a",beforePriceId:"old",currentPriceId:"new",
    invoice:{priceId:"new",periodStart:200,createdAt:250,currency:"usd",quantity:2,subtotalMinor:240,basis:"undiscounted_flat_subtotal"}},
    {id:"b",beforePriceId:"old",currentPriceId:"old",invoice:null}],
};
const balanceInput={
  windowStart:100,windowEnd:200,basis:"normalized_total_ledger",
  currencies:[{currency:"usd",state:"complete",openingMinor:100,closingMinor:150,
    entries:[{id:"payment",at:110,kind:"payment",grossMinor:100,feeMinor:10,netMinor:90},
      {id:"payout",at:120,kind:"payout",grossMinor:-40,feeMinor:0,netMinor:-40}]}],
};
async function child<T>(entry:string,args:string[],fn:(client:Client)=>Promise<T>):Promise<T>{
  const client=new Client({name:"stripe-stdio-test",version:"0.1.0"});
  const transport=new StdioClientTransport({command:process.execPath,args:["--import","tsx",entry,...args],cwd,stderr:"pipe"});
  try{await client.connect(transport);return await fn(client);}
  finally{await client.close();}
}
const call=async(client:Client,name:string,args:Record<string,unknown>)=>CallToolResultSchema.parse(await client.callTool({name,arguments:args}));
const bytes=(r:unknown)=>Buffer.byteLength(JSON.stringify(r),"utf8");
describe("Stripe offline candidate stdio",()=>{
  it("preserves canonical evidence in both text modes on real child processes",async()=>{
    const get=async(mode:string)=>child(fixture,[mode],async client=>{
      expect(client.getServerVersion()?.name).toBe("hugr-mcp");
      const list=await client.listTools();
      expect(list.tools.map(t=>t.name)).toEqual([balance,price]);
      for(const t of list.tools)expect(t.annotations).toMatchObject({openWorldHint:false,readOnlyHint:true,destructiveHint:false});
      const p=await call(client,price,priceInput),b=await call(client,balance,balanceInput);
      expect(p.isError).not.toBe(true);expect(b.isError).not.toBe(true);
      expect(p.structuredContent).toMatchObject({tool:price,decision:{score:50,confidence:1},findings:{counts:{migrated:1,invoiceMatches:1}}});
      expect(b.structuredContent).toMatchObject({tool:balance,decision:{score:100,confidence:1},findings:{currencies:[{residualMinor:0,observedNetMinor:50}]}});
      return [p,b] as const;
    });
    const full=await get("json"),summary=await get("summary");
    for(const [i,name] of [price,balance].entries()){
      const f=full[i]!,s=summary[i]!;
      expect(s.structuredContent).toEqual(f.structuredContent);
      const text=f.content[0];if(text?.type!=="text")throw Error("missing text fallback");
      expect(JSON.parse(text.text)).toEqual(f.structuredContent);
      expect(bytes(s)).toBeLessThan(bytes(f));
      console.info("HUGR_STRIPE_STDIO_BENCHMARK "+JSON.stringify({tool:name,fullBytes:bytes(f),summaryBytes:bytes(s),structuredBytes:bytes(f.structuredContent),providerCalls:0}));
    }
  });
  it("does not fabricate a score or echo unsupported input fields",async()=>{
    await child(fixture,["summary"],async client=>{
      const bad=await call(client,price,{...priceInput,apiKey:"synthetic-secret"});
      expect(bad).toMatchObject({isError:true,content:[{type:"text",text:'{"error":"invalid_arguments"}'}]});
      expect(JSON.stringify(bad)).not.toContain("synthetic-secret");
      const partial=await call(client,balance,{...balanceInput,currencies:[{...balanceInput.currencies[0],state:"partial"}]});
      expect(partial).toMatchObject({isError:true,content:[{type:"text",text:'{"error":"insufficient_evidence"}'},{type:"text",text:expect.any(String)}],structuredContent:{protocol:"hugr/unscored/1",error:"insufficient_evidence"}});
      expect(partial.structuredContent).toMatchObject({protocol:"hugr/unscored/1",tool:balance,findings:{counts:{assessable:0},currencies:[{state:"partial",observedNetMinor:50,expectedClosingMinor:null,residualMinor:null}]}});
      expect(partial.structuredContent).not.toHaveProperty("decision");
    });
  });
  it("invokes both reviewed offline tools through the actual production CLI, but not live legacy handlers",async()=>{
    await child(production,[],async client=>{
      const names=(await client.listTools()).tools.map(t=>t.name);
      expect(names).toContain(price);expect(names).toContain(balance);
      const p=await call(client,price,priceInput),b=await call(client,balance,balanceInput);
      expect(p.isError).not.toBe(true);expect(b.isError).not.toBe(true);
      expect(p.structuredContent).toMatchObject({tool:price,decision:{score:50},findings:{counts:{invoiceMatches:1}}});
      expect(b.structuredContent).toMatchObject({tool:balance,decision:{score:100},findings:{currencies:[{residualMinor:0}]}});
      for(const name of ["stripe_price_migration_verifier","stripe_balance_fund_flow_reconciliation","aws_rds_db_cost_optimizer"]){
        expect(names).not.toContain(name);
        expect(await call(client,name,{})).toMatchObject({isError:true,content:[{type:"text",text:'{"error":"unknown_tool"}'}]});
      }
    });
  });
});
