import { expect, it } from "vitest";
import { analyze, answer, input, source } from "./decision.js";

const query = {project:"app",start:100,end:200};
const incidents = Array.from({length:10},(_,i) => ({id:"i"+i,rule:"r",opened:90}));
const rows = incidents.map((_,i) => ({id:"s"+i,incident:"i0",channel:"mail",stage:1,at:100+i}));
function run(sends = rows, coverage = "complete") {
  const data = source.parse({...query,incidents:{coverage:"complete",rows:incidents},sends:{coverage,rows:sends}});
  return answer.parse(analyze(input.parse(query),data));
}
it("separates ten sends for one incident from one send for each of ten incidents", () => {
  expect(run().rules).toEqual([{rule:"r",linkedSends:10,candidateRepeats:9}]);
  expect(run(rows.map((s,i) => ({...s,incident:"i"+i}))).rules).toEqual([{rule:"r",linkedSends:10,candidateRepeats:0}]);
  expect(run([...rows].reverse())).toEqual(run());
});
it("keeps channels, stages and unknown references separate", () => {
  const first = rows[0]!;
  expect(run([first,{...first,id:"b",channel:"chat"},{...first,id:"c",stage:2},{...first,id:"d",incident:"missing"}]))
    .toMatchObject({state:"partial",unmatchedSendIds:["d"],rules:[{linkedSends:3,candidateRepeats:0}]});
  expect(run([],"timeout").state).toBe("partial");
  expect(run([]).state).toBe("no_sends");
});
it("deduplicates by immutable send ID and rejects conflicts and malformed windows", () => {
  expect(run([...rows,rows[0]!])).toEqual({...run(),duplicateSends:1});
  expect(run([...rows,{...rows[0]!,stage:2}]).state).toBe("conflict");
  expect(() => run([{...rows[0]!,at:200}])).toThrow();
  expect(input.safeParse({...query,start:200}).success).toBe(false);
});
