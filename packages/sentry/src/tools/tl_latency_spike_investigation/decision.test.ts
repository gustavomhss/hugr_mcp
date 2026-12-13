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
it("distinguishes missing, duplicate, zero, partial and conflicting histograms", () => {
  expect(run([]).state).toBe("no_data");
  expect(run(rows.slice(1)).state).toBe("missing_pair");
  expect(run([{...fast,counts:[0,0]},...rows.slice(1)]).state).toBe("missing_pair");
  expect(run([...rows,fast])).toEqual({...run(),duplicates:1});
  expect(run([...rows,{...fast,counts:[97,1]}]).state).toBe("conflict");
  expect(run(rows,"partial")).toMatchObject({state:"partial",reweightedP95Ms:null});
});
it("requires ascending bounds, aligned vectors and valid chronology", () => {
  expect(() => run(rows,"complete",[100,100])).toThrow();
  expect(() => run(rows,"complete",[100])).toThrow();
  expect(input.safeParse({...query,split:300}).success).toBe(false);
});
