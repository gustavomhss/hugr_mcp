import {readFileSync} from 'node:fs';
import {measure} from '../wide/metrics.mjs';
import {questions} from './questions.mjs';

const ids=Object.keys(questions);
const results={};
for(const mode of ['author','clean','shift','tie','partial','modes']){
  const list={tie:['pressure'],partial:['conflicts'],modes:['claims']}[mode]??ids;
  const rows=list.map(id=>{
    const key=id+'-'+mode;
    const record=JSON.parse(readFileSync(new URL('./receipts/'+key+'.json',import.meta.url),'utf8'));
    return results[key]=measure(record);
  });
  if(rows.length>1) results[mode]=Object.fromEntries(Object.keys(rows[0]).map(k=>[k,rows.reduce((n,r)=>n+r[k],0)]));
}
console.table(results);
