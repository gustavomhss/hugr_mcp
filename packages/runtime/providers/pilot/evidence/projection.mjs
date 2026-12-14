import { compare, read } from '../../composition/v2.mjs';
import { pagedReport } from './index.mjs';

const missing=new Set(['unknown','inconclusive','unavailable','conflicting_evidence']);
const keyPart=x=>Number.isSafeInteger(x) ||
  (typeof x==='string' && x.trim().length>0 && !missing.has(x.trim().toLowerCase()));
const cell=(item,path)=>path.includes('[].') ? read(item.row,path.split('[].')[1]) : read(item.answer,path);

// Join only returned diagnostic records. A right-hand key must identify at
// most one qualifying row. Never silently choose a duplicate or multiply rows.
export function project({steps,projection,saved},results,providerReads) {
  const gaps=new Set(), sources=[], sets=[];
  for (const [i,step] of steps.entries()) {
    const {as,source,rows,on,where=[]}=step;
    const {answer,...receipt}=results[i];
    const data=rows ? read(answer,rows) : [null];
    const gap=reason=>gaps.add(as+'.'+reason);
    if (step.require?.some(r=>compare(read(answer,r.field),r.op,r.value)!==true)) gap('guard_failed');
    if (!Array.isArray(data)) gap('missing_array');
    if (answer.complete===false || answer.coverage==='partial' ||
        (rows==='rows' && answer.rowSummary?.omittedRows>0)) gap('incomplete');
    const items=[];
    for (const [index,row] of (Array.isArray(data)?data:[]).entries()) {
      const item={answer,row,index:rows?index:null};
      const checks=where.map(r=>compare(cell(item,r.field),r.op,r.value));
      if (checks.includes(false)) continue;
      if (checks.includes(null)) { gap('unknown_filter'); continue; }
      if (on) {
        const key=on.map(path=>cell(item,path));
        if (!key.every(keyPart)) { gap('missing_key'); continue; }
        item.key=JSON.stringify(key);
      }
      items.push(item);
    }
    sources.push({as,source,...receipt,examined:Array.isArray(data)?data.length:0,qualified:items.length});
    sets.push({as,items,on,rows});
  }
  const keyed=sets.filter(s=>s.on);
  const base=keyed[0]??sets.find(s=>s.rows)??sets[0];
  const lookups=keyed.slice(1).map(({as,items})=>{
    const index=new Map();
    for (const item of items) {
      if (index.has(item.key)) gaps.add(as+'.ambiguous_key');
      index.set(item.key,item);
    }
    return {as,index};
  });
  const joined=[], context=sets.filter(s=>!s.on && s!==base);
  if (!gaps.size && context.every(s=>s.items.length)) {
    const selected=new Map(context.map(s=>[s.as,s.items[0]]));
    for (const item of base.items) {
      selected.set(base.as,item);
      if (!lookups.every(({index})=>index.has(item.key))) continue;
      for (const {as,index} of lookups) selected.set(as,index.get(item.key));
      const row={trace:Object.fromEntries(steps.map(({as})=>[as,selected.get(as).index]))};
      for (const {name,as,path,type} of projection) {
        const value=cell(selected.get(as),path);
        if (value!=null && typeof value!==type) throw Error('contract_drift');
        row[name]=value??null;
      }
      joined.push(row);
    }
  }
  const complete=!gaps.size;
  const summary={scope:'returned_answers',context:sets.filter(s=>!s.on && !s.rows).map(s=>s.as),
    digest:saved.digest,providerReads,sources,
    status:complete?'evaluated':'inconclusive',gaps:[...gaps],matchedRows:complete?joined.length:null};
  return pagedReport({summary,rows:joined,complete},[...projection.map(p=>p.name),'trace']);
}
