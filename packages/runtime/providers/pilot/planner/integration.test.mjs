import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { compile,saveIntent,reuseIntent } from "./index.mjs";
import { diagnosticContracts } from "../../composition/contracts.mjs";
import { collectionRequirements } from "../../composition/index.mjs";
import { parseUniqueJSON } from "../../candidates/01-data/json.mjs";
const root=new URL("./examples/",import.meta.url);
const read=name=>parseUniqueJSON(readFileSync(new URL(name,root),"utf8"));
const cards=read("cards.json"),selected=cards.map(c=>c.source);
const host={cards,selected,available:["orders","attempts","requests"]};

test("real published contracts accept independent Stripe and Cloudflare predicates",()=>{
  const intent=read("checks.json"),result=compile({intent,...host});
  assert.equal(result.status,"ready");
  assert.equal(result.route,"composition");
  assert.deepEqual(collectionRequirements(result.request).sources,[selected[0],selected[2]]);
  const saved=saveIntent({intent,...host});
  assert.match(saved.digest,/^[a-f0-9]{64}$/);
  assert.deepEqual(reuseIntent({saved,...host}),result);
});
test("linked requires selected exact sources and host collection support",()=>{
  const intent=read("linked.json");
  assert.equal(compile({intent,...host}).route,"linked");
  const missing=compile({intent,...host,available:["orders"]});
  assert.equal(missing.status,"missing");
  assert.deepEqual(missing.needs,["missing_collection:attempts","missing_collection:requests"]);
});
test("Datadog is not an exposed v1.4 diagnostic; no substitution",()=>{
  assert.equal([...diagnosticContracts().keys()].some(k=>k.startsWith("datadog/")),false);
  const result=compile({intent:read("datadog-stripe-cloudflare.json"),...host});
  assert.equal(result.status,"missing");
  assert.deepEqual(result.needs,["missing_card:datadog_latency"]);
});
test("native dependent v1.4 plan passes the existing preflight",()=>{
  const result=collectionRequirements(read("native-composition.json"));
  assert.deepEqual(result.order,[selected[0],selected[2],selected[1]]);
});
test("published schema rejects claimed wrong type",()=>{
  const altered=structuredClone(cards);altered[0].fields.coverage="number";
  assert.equal(compile({intent:read("checks.json"),...host,cards:altered}).status,"unsupported");
});
