// Regrade the original final submissions without making model or provider requests.
import assert from "node:assert/strict";
import { isDeepStrictEqual } from "node:util";
import { readFileSync } from "node:fs";
import { cases } from "./cases.mjs";

const read = name => readFileSync(new URL(name, import.meta.url), "utf8");
const model = read("model.jsonl").trim().split("\n").map(s => JSON.parse(s));
const deterministic = JSON.parse(read("clients.json"));
const median = xs => {
  const a = [...xs].sort((x,y)=>x-y);
  return (a[Math.floor((a.length-1)/2)] + a[Math.floor(a.length/2)])/2;
};
assert.equal(model.length, cases.length * 2);
assert.equal(deterministic.length, model.length);
for (const [i,{id,expected}] of cases.entries()) {
  for (let j=0;j<2;j++) {
    const arm = (i+j)%2 ? "hugr" : "raw";
    const record = model[2*i+j], client = deterministic[2*i+j];
    for (const row of [record,client]) assert.deepEqual([row.id,row.arm],[id,arm]);
    assert.deepEqual(client.answer, expected);
    assert.match(client.sha256,/^[0-9a-f]{64}$/);
    const correct = record.stop === "answer" && record.calls>record.invalid
      && isDeepStrictEqual(record.answer,expected ?? {abstain:true});
    assert.equal(record.correct,correct);
    assert(record.routes.length && record.routes.length <= record.requests);
    for (const r of record.routes) {
      assert.equal(r.provider,"Meta");
      assert.match(r.model,/^meta\/muse-ember-1\.1(?:-20261208)?:free$/);
      assert.equal(r.cost,0);
    }
    for (const k of ["input","output","totalMs","waitMs","invalid","calls","requests"])
      assert(Number.isSafeInteger(record[k]) && record[k]>=0);
    assert(record.totalMs >= record.waitMs && record.invalid <= record.calls && record.calls<=2);
  }
}
for (const arm of ["raw","hugr"]) {
  const rows = model.filter(r=>r.arm===arm), local = deterministic.filter(r=>r.arm===arm);
  const sum = f => rows.reduce((n,r)=>n+f(r),0);
  console.log({arm,correct:sum(r=>Number(r.correct)),tasks:rows.length,input:sum(r=>r.input),output:sum(r=>r.output),
    tokens:sum(r=>r.input+r.output),calls:sum(r=>r.calls),invalid:sum(r=>r.invalid),requests:sum(r=>r.requests),
    totalMs:sum(r=>r.totalMs),waitMs:sum(r=>r.waitMs),medianMs:median(rows.map(r=>r.totalMs)),
    clientMedianMs:median(local.map(r=>r.totalMs)),failed:rows.filter(r=>!r.correct).map(r=>r.id)});
}
