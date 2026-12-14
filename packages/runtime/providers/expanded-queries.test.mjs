import assert from "node:assert/strict";
import { test } from "node:test";
import { readFile } from "node:fs/promises";
import { expandedCatalog } from "./composition/expanded.mjs";
import { deepCatalog } from "./composition/deep.mjs";
import { compositionCatalog } from "./composition/catalog.mjs";
import { fixedCompositionRegistry } from "./composition/index.mjs";
import { planner } from "./composition/planner.mjs";
import { collectBatch } from "./session.mjs";
import { fixtureRegistry } from "../../../benchmarks/smart-queries/fixtures.mjs";

const all = [...deepCatalog(), ...expandedCatalog()];

async function check(item, registry) {
  const tool = fixedCompositionRegistry(registry, {template:item.id}).get("smart_query_saved");
  const reply = await tool.invoke({},new AbortController().signal);
  assert.ok(!reply.isError,JSON.stringify(reply.content));
  return reply.structuredContent.findings;
}

test("eight more workflows cover previously unused contracts", () => {
  const ids = plans => new Set(plans.flatMap(p => p.plan.steps.map(s=>s.id)));
  const previous = ids([...compositionCatalog(), ...deepCatalog()]);
  assert.equal(expandedCatalog().length,8);
  for (const item of expandedCatalog()) {
    assert(item.plan.steps.length >= 3);
    assert(item.plan.steps.some(s=>!previous.has(s.id)));
  }
});

for(const item of all) test(item.id+" requires the reviewed population on each source", async()=>{
  const registry = await fixtureRegistry(item);
  const valid = await check(item,registry);
  assert.equal(valid.outcome,"observed",JSON.stringify(valid));
  assert.equal(valid.linked,true);
  for(const [name,tool] of registry) {
    for(const review of [undefined, {...tool.snapshot.review, group:"other"}, {...tool.snapshot.review, source:"another"}]) {
      const changed = new Map(registry);
      changed.set(name,{...tool,snapshot:{...tool.snapshot,review}});
      const result = await check(item,changed);
      assert.equal(result.outcome,"inconclusive",name);
      assert.equal(result.linked,false);
    }
  }
});

test("four 1.4 counterexamples and a same-monitor time mismatch fail closed",async()=>{
  for(const [template,source,from,to] of [
    ["checkout_mix_review","cloudflare/incident_triage","checkout","internal_wiki"],
    ["cutover_review","vercel/edge_config_investigation","store","internalwiki"],
    ["release_hidden_growth","vercel/edge_config_investigation","store","internalwiki"],
    ["release_hidden_growth","vercel/build_cache_health","rev4","unrelated"],
    ["checkout_mix_review","cloudflare/incident_triage"],
  ]) {
    const item=all.find(i=>i.id===template);
    const selected=await fixtureRegistry(item,(id,input)=>{
      if(id!==source)return;
      if(from)Object.assign(input,JSON.parse(JSON.stringify(input).replaceAll(from,to)));
      else input.observations.interruptions.pop();
    });
    assert.equal((await check(item,selected)).outcome,"inconclusive",template);
  }
});

test("local host example works for snapshot and demand, with no provider reads",async()=>{
  const selection = JSON.parse(await readFile(new URL("../examples/reviewed-build.json",import.meta.url)));
  const template="release_policy_review";
  const {registry}=await collectBatch(selection,{env:{}});
  const first=await check({id:template},registry);
  assert.equal(first.outcome,"observed");
  const api=planner(selection,0,{env:{}});
  const result=await api.execute(api.plan({template},true).receipt);
  assert.equal(result.providerReads,0);
  assert.equal(result.result.outcome,"observed");
  assert.equal(result.result.planSha256,first.planSha256);
  assert(!JSON.stringify(result).includes("release2"));
  selection.sources[0].review.population="other";
  const changed=await collectBatch(selection,{env:{}});
  assert.equal((await check({id:template},changed.registry)).outcome,"inconclusive");
});
