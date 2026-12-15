import { compare, read } from '../../composition/v2.mjs';
import { classify } from './classification.mjs';
import { emptyFilters } from './zero.mjs';
import { LIMITS, pagedReport } from './index.mjs';

const missing=new Set(['unknown','inconclusive','unavailable','conflicting_evidence']);
const keyPart=x=>Number.isSafeInteger(x) ||
  (typeof x==='string' && x.trim().length>0 && !missing.has(x.trim().toLowerCase()));
const cell=(item,path)=>path.includes('[].') ? read(item.row,path.split('[].')[1]) : read(item.answer,path);

// Each block describes a range of output positions for one anchor row.
// Decode an offset in mixed radix so even a large join retains only the
// returned input records and indexes, never its entire Cartesian product.
function indexedRows(blocks,length,context,steps,projection) {
  return {length,at(position) {
    let lo=0, hi=blocks.length;
    while (lo<hi) {
      const mid=(lo+hi)>>>1;
      if (position<blocks[mid].end) hi=mid;
      else lo=mid+1;
    }
    const {groups,start}=blocks[lo], selected=new Map(context);
    let offset=position-start;
    for (let i=groups.length-1;i>=0;i--) {
      const {as,items}=groups[i];
      selected.set(as,items[offset%items.length]);
      offset=Math.floor(offset/items.length);
    }
    const row={trace:Object.fromEntries(steps.map(({as})=>[as,selected.get(as).index]))};
    for (const {name,as,path,type} of projection) {
      const value=cell(selected.get(as),path);
      if (value!=null && typeof value!==type) throw Error('contract_drift');
      row[name]=value??null;
    }
    return row;
  }};
}

export function project({steps,projection,saved},results,providerReads,semanticReview=false) {
  const gaps=new Set(), sources=[], sets=[];
  const verified=saved.intent.output?.coverage==='verified';
  for (const [i,step] of steps.entries()) {
    const {as,source,rows,on,where=[]}=step;
    const {answer,...receipt}=results[i];
    const data=rows ? read(answer,rows) : [null];
    const gap=reason=>gaps.add(as+'.'+reason);
    if (step.require?.some(r=>compare(read(answer,r.field),r.op,r.value)!==true)) gap('guard_failed');
    if (!Array.isArray(data)) gap('missing_array');
    if (answer.complete===false || answer.coverage==='partial' ||
        (rows==='rows' && answer.rowSummary?.omittedRows>0)) gap('incomplete');
    const items=[],candidates=[],decisions=[];
    const rejected=semanticReview&&rows?[]:undefined;
    // Only explicitly requested, already projected row keys may appear on
    // excluded records. Never copy a whole source row to the audit.
    const keys=saved.intent.output?.auditKeys?projection.filter(c=>
      c.as===as&&c.path.includes('[].')&&on?.includes(c.path)):[];
    for (const [index,row] of (Array.isArray(data)?data:[]).entries()) {
      const item={answer,row,index:rows?index:null};
      const checks=where.map(r=>compare(cell(item,r.field),r.op,r.value));
      if(verified&&rows) {
        if(keys.length) item.identity=Object.fromEntries(keys.map(c=>[c.name,cell(item,c.path)??null]));
        decisions.push(item);
      }
      if(checks.includes(false)) {
        const failed=checks.indexOf(false);
        item.failed=where[failed].field;
        // Record only rows excluded by one row predicate alone. No unknown
        // sibling, missing key or failing scalar gate can support this hint.
        if(rejected&&item.failed.includes('[].')&&!checks.includes(null)&&checks.lastIndexOf(false)===failed){
          const key=on?.map(path=>cell(item,path));
          if(!key||key.every(keyPart))rejected.push({index:failed,key:JSON.stringify(key)});
        }
        continue;
      }
      if(checks.includes(null)) {
        if(!verified||!rows) { gap('unknown_filter'); continue; }
        item.unknown=where[checks.indexOf(null)].field;
      }
      if (on) {
        const key=on.map(path=>cell(item,path));
        if (!key.every(keyPart)) { gap('missing_key'); continue; }
        item.key=JSON.stringify(key);
      }
      if(verified) candidates.push(item);
      if(!item.unknown) items.push(item);
    }
    sources.push({as,source,...receipt,examined:Array.isArray(data)?data.length:0,qualified:items.length});
    sets.push({as,items,on,rows,candidates,decisions,rejected,where});
  }
  const keyed=sets.filter(s=>s.on);
  const base=keyed[0]??sets.find(s=>s.rows)??sets[0];
  const many=saved.intent.join;
  const lookups=keyed.slice(1).map(({as,items,candidates})=>{
    // An unresolved duplicate might invalidate a unique lookup. Do not
    // promote its other candidate to a verified match.
    if(verified&&!many&&new Set(candidates.map(item=>item.key)).size!==candidates.length)
      gaps.add(as+'.ambiguous_key');
    const index=new Map();
    for (const item of items) {
      if (!index.has(item.key)) index.set(item.key,[]);
      else if (!many) gaps.add(as+'.ambiguous_key');
      index.get(item.key).push(item);
    }
    return {as,index};
  });
  const blocks=[], context=sets.filter(s=>!s.on && s!==base);
  let count=0;
  if (!gaps.size && context.every(s=>s.items.length)) {
    for (const item of base.items) {
      if (!lookups.every(({index})=>index.has(item.key))) continue;
      const groups=[{as:base.as,items:[item]},...lookups.map(({as,index})=>({as,items:index.get(item.key)}))];
      let size=1;
      for (const {items} of groups) {
        if (many && size>Math.floor((many.maxRows-count)/items.length)) {
          gaps.add('join.max_rows');
          break;
        }
        size*=items.length;
      }
      if (gaps.size) break;
      blocks.push({start:count,end:count+size,groups});
      count+=size;
    }
  }
  const joined=indexedRows(blocks,gaps.size?0:count,context.map(s=>[s.as,s.items[0]]),steps,projection);
  const audit=verified&&!gaps.size?classify(sets,sources):undefined;
  const uncertain=new Set();
  if(audit) for(const row of audit) if(row.reason==='unknown_filter') uncertain.add(row.as+'.unknown_filter');
  const partial=uncertain.size>0;
  const complete=!gaps.size&&!partial;
  const summary={scope:'returned_answers',context:sets.filter(s=>!s.on && !s.rows).map(s=>s.as),
    ...(many?{join:many}:{}),digest:saved.digest,providerReads,sources,
    status:complete?'evaluated':partial?'partial':'inconclusive',
    gaps:partial?[...uncertain]:[...gaps],matchedRows:complete?joined.length:null,
    ...audit?{verifiedRows:joined.length,auditRows:audit.length}:{}};
  if(semanticReview&&complete&&!joined.length){
    const issues=emptyFilters(sets,sources);
    // Advisory details may never displace a valid report at the byte cap.
    if(issues.length&&Buffer.byteLength(JSON.stringify({...summary,zeroIssues:issues}))<=LIMITS.summaryBytes)
      summary.zeroIssues=issues;
  }
  const report=pagedReport({summary,rows:joined,complete},[...projection.map(p=>p.name),'trace']);
  if(!audit) return report;
  const fields=['as','index','state','reason','field'];
  if(saved.intent.output.auditKeys) fields.push('identity');
  const ledger=pagedReport({summary:{},rows:audit,complete:true},fields);
  return Object.freeze({...report,readAudit:ledger.readPage,close(){ledger.close();report.close();}});
}
