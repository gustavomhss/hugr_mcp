import { isDeepStrictEqual } from "node:util";
import { cases, replayRuns } from "./vercel-rest.js";

for (const [scenario, script] of Object.entries(cases)) {
  const composite = await replayRuns(script, "composite");
  const batch = await replayRuns(script, "batch");
  const agree = isDeepStrictEqual(composite.display, batch.display);
  console.log(JSON.stringify({ source: "synthetic", scenario, readsPerArm: composite.reads, agree,
    answer: composite.display.answer, contentBytes: { composite: composite.bytes, batch: batch.bytes } }));
  if (!agree || composite.display.status !== "supported") process.exitCode = 1;
}
