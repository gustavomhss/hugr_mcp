import {readFileSync} from 'node:fs';
import {measure} from '../wide/metrics.mjs';
import {batches} from './questions.mjs';

const result={};
for(const [mode,list] of Object.entries(batches)){
  const records=list.map(id=>{
    const key=id+'-'+mode;
    const r=JSON.parse(readFileSync(new URL('./receipts/'+key+'.json',import.meta.url),'utf8'));
    return result[key]=measure(r);
  });
  if(records.length>1) result[mode]=Object.fromEntries(Object.keys(records[0]).map(k=>[k,records.reduce((n,v)=>n+v[k],0)]));
}
console.table(result);
