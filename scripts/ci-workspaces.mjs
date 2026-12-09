import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";

export function planWorkspaces(inventory) {
  if(inventory.schemaVersion!==1||!Array.isArray(inventory.tools)||inventory.tools.length===0)throw Error("invalid inventory for CI");
  const names=new Set();
  for(const tool of inventory.tools){
    if(typeof tool.id!=="string"||!/^[a-z0-9][a-z0-9_-]*\/[a-z0-9][a-z0-9_]*$/.test(tool.id))throw Error("invalid tool id for CI");
    names.add("@hugr/"+tool.id.split("/")[0]);
  }
  return ["@hugr/mcp-runtime",...[...names].sort()];
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  const inventory=JSON.parse(readFileSync(new URL("../catalog/inventory.json",import.meta.url),"utf8"));
  process.stdout.write("workspaces="+JSON.stringify(planWorkspaces(inventory))+"\n");
}
