// Count all model turns, including rejected calls, incorrect answers and
// repeated context. Server execution without a model is a separate control.
import {readFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {questions} from './questions.mjs';

export function measure(r) {
  const sum=key=>r.usage.reduce((n,u)=>n+u[key],0);
  const calls=r.turns.flatMap(t=>t.calls);
  const save=r.turns.findIndex(t=>t.calls.some(c=>c.data?.saved));
  return {
    turns:r.usage.length,calls:calls.length,errors:calls.filter(c=>c.data?.error).length,
    prompt:sum('inputTokens'),output:sum('outputTokens'),tokens:sum('inputTokens')+sum('outputTokens'),
    throughSave:r.usage.slice(0,save+1).reduce((n,u)=>n+u.inputTokens+u.outputTokens,0),
    modelMs:sum('elapsedMs'),cost:sum('cost'),
  };
}

export function report(read) {
  const ids=Object.keys(questions);
  const rows={};
  for(const mode of ['author','clean','shift','tie']) {
    const group=mode==='tie'?['pulse']:ids;
    const subset=group.map(id=>rows[id+'-'+mode]=measure(read(id,mode)));
    rows[mode]=Object.fromEntries(Object.keys(subset[0]).map(k=>[k,subset.reduce((n,r)=>n+r[k],0)]));
  }
  for(const mode of ['clean','shift','tie']) rows['simulation-'+mode]=measure(read('simulation',mode));
  for(const mode of ['clean','shift']) rows['pagination-'+mode]=measure(read('pagination',mode));
  return rows;
}

if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url)
  console.table(report((id,mode)=>JSON.parse(readFileSync(new URL('./receipts/'+id+'-'+mode+'.json',import.meta.url)))));
