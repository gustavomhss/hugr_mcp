import { describe,it,expect } from "vitest";
import { readFile } from "node:fs/promises";
import { unscoredCases,unscoredDistinctionCases } from "./unscored-cases.mjs";
import { withSnapshotClient,callSnapshot,productionEntry } from "./offline-snapshot-harness.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { UNSCORED_PROTOCOL } from "../src/unscored-evidence.js";

describe("all qualified offline unscored results over production stdio",()=>{
  it("preserves bounded findings, legacy errors and schema validity in both text modes",async()=>{
    const inventory=JSON.parse(await readFile(new URL("../../../catalog/inventory.json",import.meta.url),"utf8"));
    const expected=inventory.tools.filter((t:{status:string})=>t.status==="qualified").map((t:{mcpName:string})=>t.mcpName).sort();
    expect(unscoredCases.map(c=>c.name).sort()).toEqual(expected);
    expect(new Set(unscoredCases.map(c=>c.name)).size).toBe(expected.length);
    expect(unscoredDistinctionCases.length).toBeGreaterThanOrEqual(2);
    const allCases=[...unscoredCases,...unscoredDistinctionCases];
    const modes:CallToolResult[][]=[];
    for(const mode of ["json","summary"] as const){
      // Pass the policy explicitly; the SDK default environment omits it.
      modes.push(await withSnapshotClient(productionEntry,[],async client=>{
          // Required: the official client caches the declared output validators.
          const list=await client.listTools();
          expect(list.tools.map(t=>t.name).sort()).toEqual(expected);
          for(const tool of list.tools)expect(tool.outputSchema).toMatchObject({type:"object",anyOf:expect.any(Array)});
          const results:CallToolResult[]=[];
          for(const fixture of allCases){
            const result=await callSnapshot(client,fixture.name,fixture.args);
            expect(result.isError,fixture.name).toBe(true);
            expect(result.content,fixture.name).toHaveLength(2);
            expect(result.content[0],fixture.name).toEqual({type:"text",text:'{"error":"insufficient_evidence"}'});
            expect(result.structuredContent,fixture.name).toMatchObject({
              protocol:UNSCORED_PROTOCOL,tool:fixture.name,error:"insufficient_evidence",findings:fixture.expectedFindings,
            });
            expect(Object.keys(result.structuredContent??{}).sort(),fixture.name).toEqual(["error","findings","protocol","tool"]);
            const detail=result.content[1];if(detail?.type!=="text")throw Error("missing unscored JSON evidence: "+fixture.name);
            expect(JSON.parse(detail.text),fixture.name).toEqual(result.structuredContent);
            expect(Buffer.byteLength(detail.text,"utf8"),fixture.name).toBeLessThanOrEqual(20_000);
            results.push(result);
          }
          return results;
      },mode));
    }
    expect(modes[1]).toEqual(modes[0]);
    console.info("HUGR_UNSCORED_STDIO "+JSON.stringify({qualified:expected.length,unscoredInvoked:unscoredCases.length,distinctionCases:unscoredDistinctionCases.length,textModes:2,legacyFirstBlock:true,structuredParity:true}));
  },30_000);
});
