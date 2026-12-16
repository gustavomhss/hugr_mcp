import test from "node:test";
import assert from "node:assert/strict";
import { z } from "zod";
import { analyze, source, answer } from "@hugr/sentry/decision/release_regression_analysis";
import { collectors } from "./sentry.mjs";
import { histories } from "./sentry.history.examples.mjs";
import { examples } from "./sentry.examples.mjs";

const id = "sentry/release_regression_analysis", collector = collectors[id];
const {first,second} = histories[id];
async function run(e, previous=null, options={}) {
  const cfg = collector.config.parse({...e.options,...options});
  let saved;
  const data = source.parse(await collector.collect(cfg,{
    now:e.now, get:(path,query)=>e.mock({path,query}),
    history:{previous,save(value){saved={at:e.now,value:structuredClone(value)};}},
  }));
  assert.ok(saved);
  return {saved,data,result:answer.parse(analyze(e.query,data))};
}
test("stable deployment identity, optional state and required history",async()=>{
  assert.doesNotThrow(()=>z.toJSONSchema(collector.config,{io:"input"}));
  assert.equal(collector.historyKey(examples[id].options),null);
  assert.deepEqual(collector.historyKey(first.options),collector.historyKey(second.options));
  for (const override of [{organization:"other"},{environment:"test"},{projectId:"12"},
    {issues:[{id:"77",alias:"changed"}]},{issues:[{id:"78",alias:"bug"}]}])
    assert.notDeepEqual(collector.historyKey(first.options),collector.historyKey({...second.options,...override}));
  await assert.rejects(collector.collect(first.options,{now:first.now}));
  assert.throws(()=>collector.config.parse({...first.options,issues:examples[id].options.issues}));
  assert.throws(()=>collector.config.parse({...first.options,baseline:{at:1,rows:[{issue:"bug",state:"open"}]}}));
  assert.throws(()=>collector.config.parse({...first.options,baseline:{at:first.options.start,rows:[{issue:"other",state:"open"}]}}));
});
test("prior resolution and next deployment occurrence form a recurrence",async()=>{
  const a = await run(first);
  assert.deepEqual(a.result.resolvedInWindow,["bug"]);
  assert.doesNotMatch(JSON.stringify(a.saved),/change1|aaaaaaaa|acme|prod|v2/);
  assert.deepEqual((await run(first,a.saved)).result,a.result);
  const b = await run(second,a.saved);
  assert.equal(b.result.state,"observed");
  assert.deepEqual(b.result.recurring,["bug"]);
  assert.equal((await run(second)).result.state,"partial");
  const unseeded = await run(first,null,{baseline:undefined});
  assert.equal(unseeded.result.state,"partial");
  assert.deepEqual((await run(second,unseeded.saved)).result.recurring,["bug"]);
});
test("gaps, partial records and conflicts cannot become a complete baseline",async()=>{
  const a = await run(first);
  const gap = await run(second,a.saved,{start:second.options.start+1});
  assert.equal(gap.result.state,"partial");
  assert.deepEqual(gap.result.insufficientHistory,["bug"]);
  await assert.rejects(run(second,a.saved,{start:second.options.start-1}));
  await assert.rejects(run(second,a.saved,{baseline:{at:second.options.start,rows:[{issue:"bug",state:"open"}]}}));
  const partial = await run(first,null,{transitions:{...first.options.transitions,coverage:"partial"}});
  assert.equal((await run(second,partial.saved)).result.state,"partial");
  const tied = await run(first,null,{transitions:{coverage:"complete",rows:[
    {...first.options.transitions.rows[0],at:first.options.start+2}]}});
  assert.equal(tied.result.state,"conflict");
  assert.equal((await run(second,tied.saved)).result.state,"partial");
});
test("reject malformed persisted data and cross-window identity reuse",async()=>{
  const {saved} = await run(first);
  await assert.rejects(run(second,{...saved,value:{...saved.value,unexpected:true}}));
  await assert.rejects(run(second,{...saved,value:{...saved.value,after:[{issue:"other",state:"resolved"}]}}));
  await assert.rejects(run(second,saved,{transitions:{coverage:"complete",rows:[
    {...first.options.transitions.rows[0],at:second.options.start+1}]}}));
});
test("a previous unseen state cannot certify lifetime absence across windows",async()=>{
  const a = await run(first,null,{baseline:{at:first.options.start,rows:[{issue:"bug",state:"unseen"}]},
    transitions:{coverage:"complete",rows:[]}});
  assert.deepEqual(a.result.newIssues,["bug"]);
  assert.deepEqual((await run(second,a.saved)).result.insufficientHistory,["bug"]);
});

test("a repeated or extended window still excludes event and change IDs from its predecessor",async()=>{
  const a = await run(first);
  const withEvents = transform => ({...second, async mock(request) {
    const result = await second.mock(request);
    if (Array.isArray(result.body)) result.body = transform(result.body);
    return result;
  }});
  const reused = withEvents(([event])=>[{...event,eventID:"a".repeat(32)}]);
  const invalid = /invalid_or_incomplete_sentry_evidence/;
  await assert.rejects(run(reused,a.saved),invalid);
  const empty = await run(withEvents(()=>[]),a.saved);
  assert.equal(empty.result.state,"no_activity");
  const repeated = await run(second,empty.saved);
  assert.deepEqual(repeated.result.recurring,["bug"]);
  assert.deepEqual((await run(second,repeated.saved)).result,repeated.result);
  for (const {saved} of [empty,repeated]) {
    for (const extra of [0,60]) {
      const options = {end:second.options.end+extra};
      const now = second.now+extra;
      await assert.rejects(run({...reused,now},saved,options),invalid);
      await assert.rejects(run({...second,now},saved,{...options,transitions:{coverage:"complete",rows:[
        {...first.options.transitions.rows[0],at:second.options.start+1}]}}),invalid);
    }
  }
  const legacy = structuredClone(a.saved);
  delete legacy.value.priorIds;
  assert.deepEqual((await run(second,legacy)).result,repeated.result);
  await assert.rejects(run(first,legacy),invalid);
});
