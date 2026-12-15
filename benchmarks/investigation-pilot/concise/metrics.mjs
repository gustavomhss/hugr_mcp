import {readFileSync} from 'node:fs';
import {measure} from '../wide/metrics.mjs';
import {expected} from './criteria.mjs';
const ids=Object.keys(expected);

export function totals(receipts){
  const turns=receipts.flatMap(r=>r.turns);
  const measured=receipts.map(measure);
  const save=receipts.map(r=>r.turns.findIndex(t=>t.calls.some(c=>c.data?.saved)));
  const sum=k=>measured.reduce((n,m)=>n+m[k],0);
  const complete=save.every(i=>i>=0);
  return {
    saveTurns:complete?save.reduce((n,i)=>n+i+1,0):null,
    saveCalls:complete?receipts.reduce((n,r,i)=>n+r.turns.slice(0,save[i]+1).flatMap(t=>t.calls).length,0):null,
    saveTokens:complete?sum('throughSave'):null,
    turns:turns.length,calls:sum('calls'),errors:sum('errors'),tokens:sum('tokens'),
    modelMs:sum('modelMs'),cost:sum('cost'),
  };
}

const table={};
for(const arm of ['standard','compact','workspace'])for(const mode of ['author','reuse']){
  const receipts=ids.map(id=>{
    const key=[arm,id,mode].join('-');
    const r=JSON.parse(readFileSync(new URL('./receipts/'+key+'.json',import.meta.url)));
    table[key]={stop:r.stop,...totals([r])};
    return r;
  });
  table[arm+'-'+mode]=totals(receipts);
}
console.table(table);
