import { expect, it } from "vitest";
import { analyze, answer, input, source } from "./decision.js";

const query = {release:"v2",environment:"prod"};
const data = {...query,start:100,end:200,
  baseline:{coverage:"complete",rows:[{issue:"A",state:"unseen"},{issue:"B",state:"resolved"}]},
  occurrences:{coverage:"complete",rows:[{id:"a",issue:"A",at:100},{id:"b",issue:"B",at:130}]},
  transitions:{coverage:"complete",rows:[{id:"t",issue:"A",at:140,action:"resolved"}]}};
function run(partial:Partial<typeof data> = {}) {
  return answer.parse(analyze(input.parse(query),source.parse({...data,...partial})));
}
it("finds recurrence behind a balanced count and deduplicates occurrences", () => {
  expect(run()).toMatchObject({state:"observed",newIssues:["A"],resolvedInWindow:["A"],transient:["A"],recurring:["B"],netNewMinusResolved:0});
  expect(run({occurrences:{...data.occurrences,rows:[...data.occurrences.rows,...data.occurrences.rows].reverse()}})).toEqual(run());
});
it("does not equate an explicit reopen with a new occurrence", () => {
  expect(run({occurrences:{coverage:"complete",rows:[]},transitions:{coverage:"complete",rows:[{id:"x",issue:"B",at:115,action:"reopened"}]}}))
    .toMatchObject({reopened:["B"],recurring:[],newIssues:[]});
});
it("requires explicit history and complete coverage", () => {
  expect(run({baseline:{coverage:"complete",rows:[]}})).toMatchObject({state:"partial",insufficientHistory:["A","B"],netNewMinusResolved:null});
  expect(run({transitions:{...data.transitions,coverage:"partial"}}).state).toBe("partial");
  expect(run({release:"other"}).state).toBe("scope_mismatch");
});
it("does not invent chronology or choose between conflicting identities", () => {
  expect(run({transitions:{coverage:"complete",rows:[{...data.transitions.rows[0]!,at:100}]}}).conflictingIssues).toEqual(["A"]);
  expect(run({occurrences:{coverage:"complete",rows:[...data.occurrences.rows,{id:"a",issue:"B",at:140}]}}).conflictingIssues).toEqual(["A","B"]);
  expect(() => run({end:140})).toThrow();
});

it("isolates the latest recurrence episode, version ties and subsequent status changes",()=>{
  const occurrences=[{id:"e1",issue:"B",at:101},{id:"e2",issue:"B",at:130},{id:"e3",issue:"B",at:130}];
  const transitions=[{id:"r1",issue:"B",at:110,action:"resolved"},{id:"r2",issue:"B",at:140,action:"resolved"},
    {id:"o1",issue:"B",at:141,action:"reopened"}];
  const review=(events=occurrences,changes=transitions,coverage="complete")=>answer.parse(analyze(query,source.parse({
    ...data,eventVersions:{previous:"v1",rows:[{event:"e1",version:"v1"},{event:"e2",version:"v2"}]},
    occurrences:{coverage:"complete",rows:events},transitions:{coverage,rows:changes},
  })));
  const result=review();
  expect(result.recurringByVersion?.previous).toEqual(["B"]);
  expect(result.lastRecurrences).toEqual([{issue:"B",priorResolutionAt:110,lastAt:130,
    serving:["release","unknown"],subsequentResolutionAt:140,followup:"reopened_again"}]);
  expect(review([...occurrences].reverse(),[...transitions].reverse())).toEqual(result);
  expect(review(occurrences,transitions.slice(0,2)).lastRecurrences?.[0]?.followup).toBe("resolved_again");
  expect(review(occurrences,[...transitions,{...transitions[1]!,at:130,id:"bad"}]).lastRecurrences).toBeUndefined();
  expect(review(occurrences,transitions,"partial").lastRecurrences).toBeUndefined();
});
