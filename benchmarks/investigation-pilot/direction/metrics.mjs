import {readFileSync} from 'node:fs';
import {measure} from '../wide/metrics.mjs';
const rows={};
for(const prefix of ['','mirror-'])for(const mode of ['author','reuse'])for(const id of ['up','down']){
  const key=prefix+id+'-'+mode;
  const r=JSON.parse(readFileSync(new URL('./receipts/'+key+'.json',import.meta.url),'utf8'));
  rows[key]={stop:r.stop,...measure(r)};
}
console.table(rows);
