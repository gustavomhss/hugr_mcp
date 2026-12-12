import { strict as assert } from "node:assert";
import { parallelSession } from "./parallel-session.js";
import { runIssuing, stripeCases } from "./stripe-rest.js";
import { runTimeline, timelineCases } from "./timeline-cases.js";

type Observation = { display: { answer: string }; reads: number; bytes: number };
async function compare<T>(target: string, cases: Record<string, T>,
  run: (script: T, mode: "composite" | "batch") => Promise<Observation>) {
  const rows = [];
  for (const [scenario, script] of Object.entries(cases)) {
    const [composite, batch] = await Promise.all([run(script, "composite"), run(script, "batch")]);
    assert.deepEqual(composite.display, batch.display);
    assert.equal(composite.reads, batch.reads);
    rows.push({ target, scenario, readsPerArm: composite.reads, display: composite.display,
      contentBytes: { composite: composite.bytes, batch: batch.bytes } });
  }
  return rows;
}

const session = await parallelSession();
const [stripe, timeline] = await Promise.all([
  compare("stripe", stripeCases, runIssuing), compare("timeline", timelineCases, runTimeline),
]);
for (const row of [session, ...stripe, ...timeline]) console.log(JSON.stringify({ source: "synthetic", ...row }));
