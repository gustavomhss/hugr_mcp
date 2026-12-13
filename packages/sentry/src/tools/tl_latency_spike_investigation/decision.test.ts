import { expect, it } from "vitest";
import { analyze, answer, input, source } from "./decision.js";

const query = {service:"api",start:100,split:200,end:300};
const fast = {route:"fast",start:100,end:200,counts:[98,0]};
const rows = [fast,{...fast,route:"slow",counts:[0,2]},
  {...fast,start:200,end:300,counts:[90,0]},{route:"slow",start:200,end:300,counts:[0,10]}];
function run(histograms = rows, coverage = "complete", upperMs = [100,900]) {
  return answer.parse(analyze(input.parse(query),source.parse({service:"api",coverage,upperMs,histograms})));
}
it("separates the traffic shift from within-route changes", () => {
  expect(run()).toMatchObject({state:"compared",baselineP95Ms:100,recentP95Ms:900,reweightedP95Ms:100,worsenedRoutes:[]});
  expect(run([...rows].reverse())).toEqual(run());
});
it("uses all buckets with exact inclusive p95 even when route p95s differ", () => {
  const mix = rows.map((r,i) => ({...r,counts:[[50,0],[50,0],[90,10],[1,0]][i]!}));
  expect(run(mix)).toMatchObject({recentP95Ms:900,reweightedP95Ms:100,worsenedRoutes:["fast"]});
});
it("keeps the fixed mix when a route is absent or explicitly empty in a complete baseline", () => {
  for (const first of [[], [{...fast,counts:[0,0]}]]) {
    const result = run([...first,...rows.slice(1)]);
    expect(result).toMatchObject({state:"compared",baselineP95Ms:900,recentP95Ms:900,reweightedP95Ms:900,
      addedRoutes:[{route:"fast",recentSamples:90}],worsenedRoutes:[]});
    expect(result.routes[0]).toMatchObject({route:"fast",baselineSamples:first.length ? 0 : null,
      baselineP95Ms:null,baselineRange:null,recentSamples:90,recentP95Ms:100});
  }
});
it("preserves a rise across the original routes when a new route contributes one sample", () => {
  const added = {route:"new",start:200,end:300,counts:[1,0]};
  const table = [fast,rows[1]!,{...rows[2]!,counts:[65,25]},rows[3]!,added];
  const result = run(table);
  expect(result).toMatchObject({state:"compared",baselineP95Ms:100,recentP95Ms:900,reweightedP95Ms:900,
    histogramRanges:{reweighted:{aboveMs:100,throughMs:900}},
    addedRoutes:[{route:"new",recentSamples:1}],worsenedRoutes:["fast"]});
  expect(run([...table].reverse())).toEqual(result);
  expect(run([...table,added])).toEqual({...result,duplicates:1});
  const partial = run(table,"partial");
  expect(partial).toMatchObject({state:"partial",baselineP95Ms:null,recentP95Ms:null,reweightedP95Ms:null});
  expect(partial.addedRoutes).toBeUndefined();
});
it("counts added traffic in recent samples only, even when it changes both recent p95s", () => {
  const first = {...fast,counts:[19,0],durationsMs:Array(19).fill(80)};
  const second = {...first,start:200,end:300};
  const added = {...second,route:"new",counts:[0,2],durationsMs:[500,620]};
  const result = run([added,first,second]);
  expect(result).toMatchObject({state:"compared",baselineP95Ms:100,recentP95Ms:900,reweightedP95Ms:100,
    addedRoutes:[{route:"new",recentSamples:2}],worsenedRoutes:[]});
  expect(result.exact).toEqual({baselineP95Ms:80,recentP95Ms:500,reweightedP95Ms:80,deltaMs:0,worsenedRoutes:[]});
  expect(result.routes[1]!.exact).toEqual({baselineP95Ms:null,recentP95Ms:620});
});
it("distinguishes missing, duplicate, zero, partial and conflicting histograms", () => {
  expect(run([]).state).toBe("no_data");
  for (const table of [rows.slice(2), [{...fast,counts:[0,0]},...rows.slice(2)],
    rows.slice(0,3), [...rows.slice(0,3),{...rows[3]!,counts:[0,0]}],
    [...rows.slice(0,3),{...rows[3]!,route:"new"}]]) {
    expect(run(table)).toMatchObject({state:"missing_pair",reweightedP95Ms:null});
  }
  expect(run([...rows,fast])).toEqual({...run(),duplicates:1});
  expect(run([...rows,{...fast,counts:[97,1]}]).state).toBe("conflict");
  expect(run(rows,"partial")).toMatchObject({state:"partial",reweightedP95Ms:null});
});
it("requires ascending bounds, aligned vectors and valid chronology", () => {
  expect(() => run(rows,"complete",[100,100])).toThrow();
  expect(() => run(rows,"complete",[100])).toThrow();
  expect(input.safeParse({...query,split:300}).success).toBe(false);
});

it("models individual replacements with fixed weights even when the route p95 is unchanged", () => {
  // The fast route reaches exactly 95% at the lower bound. Together with
  // 2% slow traffic this still moves aggregate p95 to the upper bucket.
  const mix = rows.map((r, i) => ({ ...r, counts: [[98,0], [0,2], [19,1], [0,10]][i]! }));
  const answer = run(mix);
  expect(answer.worsenedRoutes).toEqual([]);
  expect(answer.routeScenarios).toEqual([
    { route:"fast", baselineSamples:98, recentSamples:20, modeledP95Ms:100, histogramRange:{aboveMs:null,throughMs:100} },
    { route:"slow", baselineSamples:2, recentSamples:10, modeledP95Ms:900, histogramRange:{aboveMs:100,throughMs:900} },
  ]);
  expect(run([...mix].reverse())).toEqual(answer);
  expect(run().routeScenarios).toBeUndefined();
  expect(run(mix,"partial").routeScenarios).toBeUndefined();
  expect(run(mix.slice(0,-1)).routeScenarios).toBeUndefined();
});

it("preserves ties, exact sub-bucket shifts and cases where a single restoration is insufficient", () => {
  const pair = (slow: number) => rows.map((r,i) => ({...r, counts:[100],
    durationsMs:Array.from({length:100},(_,j) => i<2 || j>=slow ? 1 : 2.5)}));
  const tied = run(pair(10),"complete",[100]);
  expect(tied.exact?.reweightedP95Ms).toBe(2.5);
  expect(tied.routeScenarios?.map(r => [r.route,r.modeledP95Ms,r.histogramRange]))
    .toEqual([["fast",1,undefined],["slow",1,undefined]]);
  const joint = run(pair(11),"complete",[100]);
  expect(joint.routeScenarios?.map(r=>r.modeledP95Ms)).toEqual([2.5,2.5]);
});
