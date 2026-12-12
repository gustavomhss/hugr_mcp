import { isDeepStrictEqual } from "node:util";
import { cases, replayHealth } from "./sentry-rest.js";

for (const [scenario, script] of Object.entries(cases)) {
  const composite = await replayHealth(script, "composite");
  const batch = await replayHealth(script, "batch");
  const agree = isDeepStrictEqual(composite.display, batch.display);
  console.log(JSON.stringify({ source: "synthetic", scenario, readsPerArm: composite.reads, agree,
    display: composite.display, contentBytes: { composite: composite.bytes, batch: batch.bytes } }));
  if (!agree || composite.display.status !== "supported") process.exitCode = 1;
}
