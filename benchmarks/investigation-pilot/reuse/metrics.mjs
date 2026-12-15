import {readFileSync} from 'node:fs';
import {measure} from '../wide/metrics.mjs';
import {cases} from './criteria.mjs';

const table={};
for(const arm of ['original','workspace','named']){
  const totals={};
  for(const id of Object.keys(cases)){
    const key=arm+'-'+id;
    const r=JSON.parse(readFileSync(new URL('./receipts/'+key+'.json',import.meta.url)));
    const {throughSave,...metrics}=measure(r);
    table[key]={stop:r.stop,...metrics};
    for(const [field,value] of Object.entries(metrics))totals[field]=(totals[field]??0)+value;
  }
  table[arm]=totals;
}
console.table(table);
