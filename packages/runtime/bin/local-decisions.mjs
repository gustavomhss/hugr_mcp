#!/usr/bin/env node
// Development candidate launcher only. Never accept file paths from MCP.
import { runLocalDecisions } from "./local-decisions-main.mjs";

const [flag,path,...extra]=process.argv.slice(2);
if(flag==="--investigate-performance"||flag==="--performance-plan"){
  // Opt-in development candidate. Preserve the released command forms and
  // the Studio loader on the default path; do not register PERF in the archive.
  try{
    const {isAbsolute}=await import("node:path");
    if(!path||!isAbsolute(path)||extra.length)throw Error("invalid_selection");
    await import("tsx");
    const {loadFile}=await import("../providers/files.mjs");
    const {performancePlan,createPerformanceRegistry}=await import("../providers/performance-candidate.mjs");
    const raw=await loadFile(path);
    if(flag==="--performance-plan"){
      process.stdout.write(JSON.stringify(performancePlan(raw),null,2)+"\n");
    }else{
      const {createLocalServer}=await import("../src/server.ts");
      const {readResultTextMode}=await import("../src/result-text.ts");
      const {StdioServerTransport}=await import("@modelcontextprotocol/sdk/server/stdio.js");
      const server=createLocalServer(await createPerformanceRegistry(raw),{
        serverInfo:{name:"hugr-mcp-performance-candidate",version:"0.1.0"},
        instructions:"Experimental PERF/1. Review scope, coverage and limitations. No remediation.",
        textMode:readResultTextMode(process.env.HUGR_MCP_TEXT_MODE),
      });
      await server.connect(new StdioServerTransport());
    }
  }catch{
    process.stderr.write("PERF candidate failed to start. Check the absolute JSON case path, scope, closed windows and provider configuration.\n");
    process.exitCode=1;
  }
}else await runLocalDecisions(() => import("tsx"), async () => {
  const { bundle } = await import("../studio/bundle.mjs");
  return bundle({ local: true });
});
