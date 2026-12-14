import assert from "node:assert/strict";
import test from "node:test";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { mkdtemp, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { semanticCatalog, semanticQuestion, readSemantic, bindSemantic, assertSemanticResult } from "./composition/semantic.mjs";
import { planRecipe, readDocument, snapshot, catalog } from "./recipes.mjs";
import { recipeFor, templates } from "../studio/model.mjs";
import { readQuestion } from "../studio/questions.mjs";

const dir = fileURLToPath(new URL("../examples/recipes/",import.meta.url));
const load = file => readDocument(join(dir,file+".json"));
const host = name => load(name+".host");
const question = async name => readQuestion(JSON.stringify(await load("../semantic-"+name)));
async function execute(q, selection) {
  const bound = bindSemantic(q,selection);
  const summary = planRecipe(q.recipe,bound).summary;
  const tool = await snapshot(q.recipe,bound,dir);
  const res = await tool.invoke({},new AbortController().signal);
  assert.equal(res.isError,undefined);
  return assertSemanticResult(q,bound,res.structuredContent.findings,summary);
}

test("every contract resolves to the existing registered adapters and portable Studio questions", () => {
  const specs = semanticCatalog();
  assert.equal(specs.length,7);
  for (const spec of specs) {
    const available = catalog.filter(c=>c.capability===spec.capability);
    assert.deepEqual(available.map(c=>c.provider).sort(),[...spec.providers].sort());
    for (const actual of available)
      for (const key of ["unit","grain","aggregation","timeBasis","currency"])
        if (Object.hasOwn(actual,key)) assert.equal(spec[key],actual[key]);
  }
  for (const template of templates) {
    const q = semanticQuestion(recipeFor(template));
    assert.deepEqual(readQuestion(JSON.stringify(q)),q);
    assert.doesNotMatch(JSON.stringify(q),/stripe|abacatepay|vercel|github|aws|azure|\.json/);
  }
});

test("Stripe and AbacatePay resolve to the same commercial orders using only private role choices", async () => {
  const q = await question("orders"), h = await host("orders");
  const first = await execute(q,h);
  assert.equal(first.delta,1100);
  for (const provider of ["stripe","abacatepay"]) {
    const selection = { ...h, select:{ before:provider, after:provider } };
    const other = provider === "stripe" ? "abacatepay" : "stripe";
    selection.sources = { ...h.sources, [other]:{ ...h.sources[other], file:"unselected.json" } };
    const r = await execute(q,selection);
    assert.equal(r.populationSha256,first.populationSha256);
    assert.equal(r.recipeSha256,first.recipeSha256);
    assert.equal(r.delta,first.delta);
    assert.equal(r.currency,"BRL");
    assert(r.inputs.every(i=>i.tool==="03-commerce/"+provider+"_fully_paid"));
    assert.equal(r.analysis.length,1);
  }
  assert.equal(h.bindings.before[0],"stripe");
});

test("AWS and Azure swaps preserve the workload mapping but can change the cost comparison", async () => {
  const q = await question("cloud"), h = await host("cloud");
  const a = await execute(q,h), b = await execute(q,{...h, select:{before:"azure",after:"aws"}});
  assert.equal(a.recipeSha256,b.recipeSha256);
  assert.equal(a.populationSha256,b.populationSha256);
  assert.equal(a.delta,-24000000);
  assert.equal(b.delta,-1375000);
  assert.equal(b.currency,"USD");
  assert.throws(()=>bindSemantic(q,{...h,equivalentWorkloadAttested:false}),/scope_mismatch/);
  await assert.rejects(execute(q,{...h,currency:"EUR"}),/incompatible_currency/);
});

test("checkout alternatives substitute four providers without changing scope or windows",async () => {
  const q = await question("checkout"), h = await host("checkout");
  const select = { revenue:"abacatepay", deploy:"github", latency:"cloudwatch", failures:"stripe" };
  const alternatives = Object.fromEntries(Object.entries(select).map(([k,provider])=>[k,{
    provider, file:"checkout/"+k+"-"+provider+".json", coverage:"complete" }]));
  const a = await execute(q,h), b = await execute(q,{...h,select,alternatives});
  assert.equal(a.status,"coincided");
  assert.equal(b.status,a.status);
  assert.equal(a.recipeSha256,b.recipeSha256);
  assert.equal(a.populationSha256,b.populationSha256);
  assert.deepEqual(a.before,b.before);
  assert.deepEqual(a.after,b.after);
  assert(b.checks.every(c=>c.provider===select[c.key]));
  const interpreted = planRecipe(q.recipe,h).summary;
  assert.throws(()=>assertSemanticResult(q,h,b,interpreted),/invalid_report/);
  assert.throws(()=>bindSemantic(q,{...h,select}),/missing_source/);
  assert.throws(()=>bindSemantic(q,{...h,select,alternatives,sameCheckoutAttested:false}),/scope_mismatch/);
  await assert.rejects(execute(q,{...h,route:"different"}),/scope_mismatch/);
});

test("renamed roles and independent checks work while aliases of one source cannot corroborate", async () => {
  const h = await host("shop");
  const plain = JSON.stringify(await load("verified-change")).replaceAll("baseline","old").replaceAll("recent","new");
  const selection = JSON.parse(JSON.stringify(h).replaceAll("baseline","old").replaceAll("recent","new"));
  const q = semanticQuestion(JSON.parse(plain));
  const r = await execute(q,selection);
  assert.equal(r.delta,-34);
  assert.throws(()=>bindSemantic(q,{...selection,select:{audit_old:"csv"}}),/invalid_binding/);
  assert.throws(()=>bindSemantic(q,{...selection,cohorts:["fast","fast"]}),/scope_mismatch/);
});

test("reject unregistered overrides, mismatched currencies, partial coverage and unrelated orders", async () => {
  const q = await question("orders"), h = await host("orders");
  for (const [field,value] of Object.entries({currency:"USD",timeBasis:"paid_at",grain:"charge",
    aggregation:"avg",population:"any",unit:"count",coverage:"partial",capability:"work.completed.v1"})) {
    const bad = structuredClone(q);
    bad.contracts.before[field] = value;
    assert.throws(()=>readSemantic(bad),/capability_mismatch/);
  }
  assert.throws(()=>readSemantic({...q,select:{before:"stripe"}}));
  assert.throws(()=>bindSemantic(q,{...h,select:{before:"azure"}}),/capability_mismatch/);
  assert.throws(()=>bindSemantic(q,{...h,select:{extra:"stripe"}}),/invalid_roles/);
  assert.throws(()=>bindSemantic(q,{...h,after:[1700000060,1700000121]}),/window_mismatch/);
  const partial = structuredClone(h);
  partial.sources.abacatepay.coverage="partial";
  assert.throws(()=>bindSemantic(q,partial),/incomplete_evidence/);
  const dup = structuredClone(h);
  dup.orders[1].ids.stripe=dup.orders[0].ids.stripe;
  assert.throws(()=>bindSemantic(q,dup),/scope_mismatch/);
  const r = await execute(q,h), summary = planRecipe(q.recipe,h).summary;
  for (const bad of [{populationSha256:"0".repeat(64)}, {scope:"other"}, {recipeSha256:"0".repeat(64)}, {unit:"count"}])
    assert.throws(()=>assertSemanticResult(q,h,{...r,...bad},summary));
  r.inputs[0].coverage="partial";
  assert.throws(()=>assertSemanticResult(q,h,r,summary),/incomplete_evidence/);
});

test("partial capture discovered after collection cannot become a monetary delta", async t => {
  const tmp = await mkdtemp(join(tmpdir(),"semantic-"));
  t.after(()=>rm(tmp,{recursive:true,force:true}));
  const q = await question("orders"), h = await host("orders");
  const data = await load("stripe");
  data.rows[0].amount_captured--;
  h.sources.stripe.file = join(tmp,"stripe.json");
  await writeFile(h.sources.stripe.file,JSON.stringify(data));
  const r = await execute(q,h);
  assert.equal(r.status,"inconclusive");
  assert.equal(r.delta,null);
});
