#!/usr/bin/env node
// Compatibility alias for the former isolated checkout launcher.
// The actual execution path is now shared by checkout and package builds.
import { runLocalDecisions } from "./local-decisions-main.mjs";
const [flag,...args]=process.argv.slice(2);
const translate={"--schema":"--release-schema","--case":"--investigate-release","--demo":"--release-demo"};
if(!Object.hasOwn(translate,flag)){
  process.stderr.write("Use --schema, --case /absolute/plan.json or --demo C01|R01|E01|G01.\n");
  process.exitCode=1;
}else{
  process.argv=[...process.argv.slice(0,2),translate[flag],...args];
  await runLocalDecisions(()=>import("tsx"));
}
