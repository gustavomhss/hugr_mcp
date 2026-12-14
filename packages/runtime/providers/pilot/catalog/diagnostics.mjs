// Discover the public diagnostic answer surface without opening a selection.
import { diagnosticContracts, diagnosticFields } from '../../composition/contracts.mjs';

import { portable } from './portable.mjs';

export function catalogEntry(id) {
  const contracts=diagnosticContracts();
  if (id===undefined) return {sources:[...contracts.keys()].sort(),capabilities:[...portable.keys()]};
  if (portable.has(id)) return structuredClone(portable.get(id));
  const contract=contracts.get(id);
  if (!contract) throw TypeError('unknown_source');
  const {fields}=diagnosticFields([id])[id];
  return {source:id,input:structuredClone(contract.input),
    fields:Object.fromEntries(Object.entries(fields).filter(([,type])=>type!=='array'))};
}

const words=text=>text.replace(/([a-z])([A-Z])/g,'$1 $2').toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
export function findDiagnostics(sources,text) {
  const terms=new Set(words(text));
  return sources.map(({id})=>{
    const {fields}=catalogEntry(id), names=new Set(words(id));
    const matches=Object.keys(fields).filter(field=>words(field).some(w=>terms.has(w)));
    const rank=Number(id===text)*1000 + [...names].filter(w=>terms.has(w)).length*10 + Math.min(5,matches.length);
    return {source:id,rank,fields:matches.slice(0,6)};
  }).filter(d=>d.rank).sort((a,b)=>b.rank-a.rank||a.source.localeCompare(b.source))
    .slice(0,5).map(({source,fields})=>({source,fields}));
}
