// Discover the public diagnostic answer surface without opening a selection.
import { diagnosticContracts, diagnosticFields } from '../../composition/contracts.mjs';

import { portable } from './portable.mjs';

// Advertise only literal domains present on the published property itself.
// A single variant from a union would give callers an incomplete domain.
function allowedValues(root,fields) {
  const result={};
  for (const [path,type] of Object.entries(fields)) {
    if (type!=='string') continue;
    let node=root;
    for (const key of path.split('.')) {
      const property=node?.properties?.[key.replace(/\[\]$/,'')];
      node=key.endsWith('[]')?property?.items:property;
    }
    if (node?.enum?.length && node.enum.every(v=>typeof v==='string'))
      result[path]=[...node.enum];
  }
  return result;
}

export function catalogEntry(id) {
  const contracts=diagnosticContracts();
  if (id===undefined) return {sources:[...contracts.keys()].sort(),capabilities:[...portable.keys()]};
  if (portable.has(id)) return structuredClone(portable.get(id));
  const contract=contracts.get(id);
  if (!contract) throw TypeError('unknown_source');
  const {fields}=diagnosticFields([id])[id];
  return {source:id,input:structuredClone(contract.input),allowedValues:allowedValues(contract.answer,fields),
    fields:Object.fromEntries(Object.entries(fields).filter(([,type])=>type!=='array'))};
}

const stop=new Set('a an as and at be by can for from in is it of on or the to we with more than this that which are before after same'.split(' '));
const words=text=>text.replace(/([a-z])([A-Z])/g,'$1 $2').toLowerCase().split(/[^a-z0-9]+/)
  .filter(w=>w && !stop.has(w)).map(w=>w.length>4 && !/(ss|us|is)$/.test(w)?w.replace(/s$/,''):w);

// A repeated field prefix is one signal. Prefer distinct query terms,
// especially those that distinguish few of the authorized diagnostics.
export function findDiagnostics(sources,text) {
  const terms=new Set(words(text));
  const hits=new Map();
  const matching=label=>new Set(words(label).filter(w=>terms.has(w)));
  const docs=sources.map(({id})=>{
    const names=matching(id), all=new Set(names);
    const fields=Object.keys(catalogEntry(id).fields).map(path=>{
      const match=matching(path);
      for (const word of match) all.add(word);
      return {path,match};
    }).filter(f=>f.match.size);
    for (const word of all) hits.set(word,(hits.get(word)??0)+1);
    return {id,names,all,fields};
  });
  const score=match=>[...match].reduce((n,w)=>n+Math.log(1+docs.length/hits.get(w)),0);
  return docs.map(({id,names,all,fields})=>({
    source:id,exact:id===text,rank:score(all)+score(names),
    fields:fields.sort((a,b)=>score(b.match)-score(a.match)).slice(0,6).map(f=>f.path),
  })).filter(d=>d.exact || d.rank).sort((a,b)=>Number(b.exact)-Number(a.exact) ||
    b.rank-a.rank || a.source.localeCompare(b.source)).slice(0,5)
    .map(({source,fields})=>({source,fields}));
}
