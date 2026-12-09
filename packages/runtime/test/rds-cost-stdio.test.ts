import { describe,it,expect } from "vitest";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { CallToolResultSchema } from "@modelcontextprotocol/sdk/types.js";
import { fileURLToPath } from "node:url";

const name="aws_rds_db_cost_optimizer";
const cwd=fileURLToPath(new URL("..",import.meta.url));
const fixture=fileURLToPath(new URL("./rds-cost-fixture-server.ts",import.meta.url));
const production=fileURLToPath(new URL("../src/cli.ts",import.meta.url));
async function child(entry:string,args:string[],fn:(client:Client)=>Promise<void>){
  const client=new Client({name:"rds-pilot-stdio-test",version:"0.1.0"});
  const transport=new StdioClientTransport({
    command:process.execPath,args:["--import","tsx",entry,...args],cwd,stderr:"pipe",
  });
  try{await client.connect(transport);await fn(client);}
  finally{await client.close();}
}
const call=async(client:Client,args:Record<string,unknown>={})=>CallToolResultSchema.parse(await client.callTool({name,arguments:args}));
describe("RDS staged candidate over real child-process stdio",()=>{
  for(const mode of ["json","summary"] as const){
    it("connects local synthetic configuration through MCP in "+mode+" mode",async()=>{
      await child(fixture,["complete",mode],async client=>{
        expect(client.getServerVersion()?.name).toBe("hugr-mcp");
        const list=await client.listTools();
        expect(list.tools.map(t=>t.name)).toEqual([name]);
        const invalid=await call(client,{instanceIds:["fixture-other"]});
        expect(invalid).toMatchObject({isError:true,content:[{type:"text",text:'{"error":"invalid_arguments"}'}]});
        const result=await call(client);
        expect(result.isError).not.toBe(true);
        expect(result.structuredContent).toMatchObject({
          protocol:"hugr/1",tool:name,decision:{score:50,confidence:1},
          impact:{estimated_cost_usd:null},
          findings:{selectedInstances:["fixture-a","fixture-b"],calls:{instance:2,reservation:0},
            assessment:{findings:[{id:"fixture-a",rule:"review_gp2_storage"}]}},
        });
        const item=result.content[0];
        if(item?.type!=="text")throw Error("missing text");
        if(mode==="json")expect(JSON.parse(item.text)).toEqual(result.structuredContent);
        else expect(JSON.parse(item.text)).toMatchObject({tool:name,score:50});
        expect(JSON.stringify(result)).not.toContain("synthetic-secret");
        expect(JSON.stringify(result)).not.toContain("synthetic-access");
      });
    });
  }
  it("keeps unavailable observations unscored and omits raw errors",async()=>{
    await child(fixture,["unavailable","summary"],async client=>{
      const result=await call(client);
      expect(result).toMatchObject({isError:true,content:[{type:"text",text:'{"error":"insufficient_evidence"}'}]});
      expect(result).not.toHaveProperty("structuredContent");
      expect(JSON.stringify(result)).not.toContain("synthetic-private-detail");
    });
  });
  it("returns a fixed error without configuration",async()=>{
    await child(fixture,["not_configured","json"],async client=>{
      expect(await call(client)).toMatchObject({isError:true,content:[{type:"text",text:'{"error":"not_configured"}'}]});
    });
  });
  it("does not discover or invoke the staged candidate on the production CLI",async()=>{
    await child(production,[],async client=>{
      expect((await client.listTools()).tools.map(t=>t.name)).not.toContain(name);
      expect(await call(client)).toMatchObject({isError:true,content:[{type:"text",text:'{"error":"unknown_tool"}'}]});
    });
  });
});
