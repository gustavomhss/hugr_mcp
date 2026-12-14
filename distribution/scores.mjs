import {readFileSync} from "node:fs";
const sets = ["decisions/model","decisions/scale","latency/model"].map(file=>{
  const rows = readFileSync(new URL("../benchmarks/"+file+".jsonl",import.meta.url),"utf8")
    .trim().split("\n").map(line=>JSON.parse(line));
  return ["raw","hugr"].map(arm=>{
    const trials = rows.filter(row=>row.arm===arm);
    return {n:trials.length,correct:trials.filter(r=>r.correct).length,
      tokens:trials.reduce((sum,r)=>sum+r.input+r.output,0)};
  });
});
console.log(JSON.stringify(sets,null,2));
