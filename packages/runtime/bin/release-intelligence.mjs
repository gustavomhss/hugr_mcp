#!/usr/bin/env node
// Experimental checkout entrypoint. No change to the distributed 1.x CLI.
import { isAbsolute } from "node:path";
import { readFile } from "node:fs/promises";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { loadFile } from "../providers/files.mjs";
import { z } from "zod";

const args=process.argv.slice(2);
try{
 await import("tsx");
 const { releasePlanSchema,collectRelease }=await import("../providers/release-collection.mjs");
 const { releaseRegistry,releaseDemo }=await import("../providers/release-mcp.mjs");
 if(args.length===1&&args[0]==="--schema"){
   process.stdout.write(JSON.stringify(z.toJSONSchema(releasePlanSchema),null,2)+"\n");
 }else{
   let report;
   if(args.length===2&&args[0]==="--case"&&isAbsolute(args[1])){
     report=await collectRelease(await loadFile(args[1]));
   }else if(args.length===2&&args[0]==="--demo"&&["C01","R01","E01","G01"].includes(args[1])){
     const cases=JSON.parse(await readFile(new URL("../../../docs/smart-queries/03-releases/casos.json",import.meta.url),"utf8"));
     report=releaseDemo(cases.cases.find(c=>c.id===args[1]));
   }else throw Error("usage");
   const {createLocalServer}=await import("../src/server.ts");
   const {readResultTextMode}=await import("../src/result-text.ts");
   const server=createLocalServer(releaseRegistry(report),{
     serverInfo:{name:"hugr-mcp-release-intelligence-candidate",version:"0.1.0"},
     textMode:readResultTextMode(process.env.HUGR_MCP_TEXT_MODE),
     instructions:report.synthetic?"Synthetic demo. No provider access.":"Read-only release evidence. No automated approval or remediation."
   });
   await server.connect(new StdioServerTransport());
 }
}catch{
 process.stderr.write("Release Intelligence candidate failed to start. Use --schema, --case /absolute/private/plan.json, or --demo C01|R01|E01|G01. Verify checkout dependencies and authorized read-only configuration.\n");
 process.exitCode=1;
}
