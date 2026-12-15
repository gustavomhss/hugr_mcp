import {readFileSync} from 'node:fs';
import {measure} from '../wide/metrics.mjs';
import {ids} from './cases.mjs';

const table={};
for(const arm of ['standard','compact','workspace'])for(const mode of ['author','reuse'])for(const id of ids){
  const key=[arm,id,mode].join('-');
  const r=JSON.parse(readFileSync(new URL('./receipts/'+key+'.json',import.meta.url)));
  const {turns,calls,errors,tokens,throughSave,cost}=measure(r);
  const saved=r.turns.findIndex(t=>t.calls.some(c=>c.data?.saved));
  table[key]={stop:r.stop,turns,calls,errors,tokens,throughSave:saved<0?null:throughSave,
    turnsToSave:saved<0?null:saved+1,cost};
}
console.table(table);
