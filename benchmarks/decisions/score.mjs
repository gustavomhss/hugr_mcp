// Regrade final submissions from the recorded trials without any external calls.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { isDeepStrictEqual } from "node:util";
import { cases,initialCount } from "./cases.mjs";
import { wording, structured } from "./wording.mjs";

const submissions = path => readFileSync(new URL(path,import.meta.url),"utf8").trim().split("\n").map(s=>JSON.parse(s));
const original = submissions("./model.jsonl");
assert.equal(original.length,initialCount*2);
const rows = [...original,...submissions("./scale.jsonl")];
const followUp = submissions("./wording.jsonl");
const diagnostic = submissions("./structured.jsonl");
const all = [...cases,...wording,...structured];
assert.equal(new Set(all.map(c=>c.id)).size,all.length);
function verify(tasks, rows, arms) {
  assert.equal(rows.length,tasks.length*arms.length);
  assert.equal(new Set(tasks.map(c=>c.id)).size,tasks.length);
  for (const [i,c] of tasks.entries()) {
    for (let j=0;j<arms.length;j++) {
      const row=rows[arms.length*i+j];
      assert.deepEqual([row.id,row.arm],[c.id,arms[(i+j)%arms.length]]);
      assert.equal(row.inputSha256,createHash("sha256").update(JSON.stringify(c.config)).digest("hex"));
      assert.equal(row.correct,row.stop==="answer" && row.calls>row.invalid &&
        isDeepStrictEqual(row.answer,c.answer ?? {abstain:true}));
      for (const k of ["requests","input","output","calls","invalid","waitMs","totalMs"])
        assert(Number.isSafeInteger(row[k]) && row[k]>=0);
      assert(row.routes.length && row.routes.length<=row.requests && row.calls<=2 && row.calls>=row.invalid);
      assert(row.totalMs>=row.waitMs);
      for (const r of row.routes) {
        assert.equal(r.provider,"Meta");
        assert.match(r.model,/^meta\/muse-ember-1\.1(?:-20261208)?:free$/);
        assert.equal(r.cost,0);
      }
    }
  }
}

const originalArms = ["raw","hugr"], revisionArms = ["before","after"], diagnosticArms = ["structured"];
verify(cases,rows,originalArms);
verify(wording,followUp,revisionArms);
verify(structured,diagnostic,diagnosticArms);
const topics = [...new Set(cases.map(c=>c.name))];
assert.equal(topics.length,5);
const cohorts = [...topics.map(name=>[name,cases.filter(c=>c.name===name)]),
  ["initial",cases.slice(0,initialCount)],["scale",cases.slice(initialCount)],["total",cases]];
function report(name,tasks,rows,arms) {
  const summary = {name};
  for (const arm of arms) {
    const trials=rows.filter(r=>r.arm===arm && tasks.some(c=>c.id===r.id));
    const sum = k => trials.reduce((n,r)=>n+Number(r[k]),0);
    const times=trials.map(r=>r.totalMs).sort((a,b)=>a-b);
    summary[arm]={tasks:trials.length,correct:sum("correct"),tokens:sum("input")+sum("output"),
      input:sum("input"),output:sum("output"),calls:sum("calls"),invalid:sum("invalid"),requests:sum("requests"),
      totalMs:sum("totalMs"),waitMs:sum("waitMs"),medianMs:(times[Math.floor((times.length-1)/2)]+times[Math.floor(times.length/2)])/2,
      missed:trials.filter(r=>!r.correct).map(r=>r.id)};
  }
  console.log(JSON.stringify(summary));
}
for (const [name,tasks] of cohorts) report(name,tasks,rows,originalArms);
report("wording",wording,followUp,revisionArms);
report("snapshot_check",structured,diagnostic,diagnosticArms);
