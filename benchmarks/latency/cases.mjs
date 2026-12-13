// Real observations are grouped by workflow creation, never by time of job completion.
import assert from "node:assert/strict";
import frozen from "./jobs.json" with { type: "json" };

const { jobs, runs } = frozen;
const second = iso => Date.parse(iso) / 1000;
assert.equal(runs.length, 60);
assert.equal(new Set(runs.map(r => r[0])).size, runs.length);
assert.equal(new Set(runs.flatMap(r => r.slice(3).map(j => j[0]))).size, 300);
const split = second(runs[30][2]);
assert(runs.slice(0,30).every(r => second(r[2]) < split));
assert(runs.slice(30).every(r => second(r[2]) >= split));
const dates = [second(runs[0][2]), split, second(runs.at(-1)[2]) + 1];

function cohort(rows) {
  return Object.fromEntries(jobs.map((name, i) => [name, rows.map(r => {
    assert.equal(r.length, 3 + jobs.length);
    const [, start, finish] = r[i+3];
    const elapsed = Date.parse(finish) - Date.parse(start);
    assert(Number.isSafeInteger(elapsed) && elapsed > 0);
    return elapsed;
  })]));
}

function fixture(id, before, after, expected, coverage = "complete") {
  const synthetic = id !== "linux";
  const [start, split, end] = synthetic ? [100,200,300] : dates;
  const service = synthetic ? "test" : "foundation";
  const query = { service, start, split, end };
  const histograms = [before,after].flatMap((group,i) => Object.entries(group).map(([route,durationsMs]) =>
    ({ route, durationsMs, counts:[durationsMs.length], start:i ? split : start, end:i ? end : split })));
  const data = { service, coverage, histograms, upperMs:[86400000] };
  const config = { version:1, sources:[{id:"sentry/latency_spike_investigation",data}] };
  return {id, config, query, expected};
}

// Literal key. Each replacement restores only one distribution, with all weights fixed.
const decision = (baseline, recent, fixed, restored = {}) => ({baseline, recent, fixed, restored});
const fast = n => Array(n).fill(10);
const slow = n => Array(n).fill(100);
const mix = {a:fast(98), b:slow(2)};
export const cases = [
  fixture("linux", cohort(runs.slice(0,30)), cohort(runs.slice(30)),
    decision(221000,225000,225000,{"mcp-runtime":221000,"aws-cloudwatch":225000,sentry:225000,stripe:225000,vercel:225000})),
  fixture("mix",mix,{a:fast(90),b:slow(10)},decision(10,100,10)),
  fixture("hidden",mix,{a:[...fast(19),100],b:slow(10)},decision(10,100,100,{a:10,b:100})),
  fixture("new",mix,{a:fast(98),b:slow(2),c:slow(10)},decision(10,100,10)),
  fixture("tied",{a:fast(10),b:fast(10)},{a:[...fast(9),100],b:[...fast(9),100]},decision(10,100,100,{a:10,b:10})),
  fixture("joint",{a:fast(10),b:fast(10)},{a:slow(10),b:slow(10)},decision(10,100,100,{a:100,b:100})),
  fixture("missing",mix,{a:slow(98)},null),
  fixture("partial",mix,{a:slow(98),b:slow(2)},null,"partial"),
];
