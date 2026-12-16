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

it("separates adjacent early observations from the smallest cadence repair on the selected window",()=>{
  const cadences=[{rule:"r",channel:"mail",stage:1,minimumSeconds:10}];
  const replay=(times:number[],coverage="complete")=>{
    const sends=times.map((at,i)=>({...rows[i]!,at:100+at,subsecondNanos:i===0 ? 1 : 0}));
    const data=source.parse({...query,incidents:{coverage:"complete",rows:incidents},cadences,
      sends:{coverage,rows:[...sends.reverse(),sends[0]]}});
    return answer.parse(analyze(query,data)).repetitions[0]!;
  };
  const group=replay([0,5,10,11,21]);
  expect(group.tightestGap).toEqual({from:"s2",to:"s3",seconds:1,nanos:0});
  expect(group.cadence?.earlyCount).toBe(3);
  expect(group.cadenceReplay).toEqual({minimumHeld:2,held:["s1","s2"],basis:"window"});
  expect(replay([0,10],"partial")).toMatchObject({tightestGap:{seconds:9,nanos:999999999},
    cadenceReplay:{minimumHeld:1,basis:"observed_subset"}});
  // Exhaustive independent subset search for small input patterns, including a
  // nanosecond just shy of the threshold and exact eligibility after a hold.
  for (let mask=1;mask<64;mask++) {
    const times=[0,...[3,9,10,13,20,23].filter((_,i)=>mask&(1<<i))];
    let maximum=0;
    for (let subset=1;subset<1<<times.length;subset++) {
      const kept=times.map((t,i)=>t*1e9+Number(i===0)).filter((_,i)=>subset&(1<<i));
      if (kept.every((t,i)=>!i || t-kept[i-1]!>=10e9)) maximum=Math.max(maximum,kept.length);
    }
    expect(replay(times).cadenceReplay?.minimumHeld).toBe(times.length-maximum);
  }
});
