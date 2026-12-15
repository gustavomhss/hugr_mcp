// Discover the public diagnostic answer surface without opening a selection.
import { diagnosticContracts, diagnosticFields } from '../../composition/contracts.mjs';

import { portable } from './portable.mjs';

// Advertise only literal domains present on the published property itself.
// A single variant from a union would give callers an incomplete domain.
function allowedValues(root,fields,nullable=false) {
  const result={};
  for (const [path,type] of Object.entries(fields)) {
    if (type!=='string') continue;
    let node=root;
    for (const key of path.split('.')) {
      const property=node?.properties?.[key.replace(/\[\]$/,'')];
      node=key.endsWith('[]')?property?.items:property;
    }
    // Only collapse a union with exactly one non-null branch. Multiple
    // string branches may have different domains, including open strings.
    if(nullable&&node){
      const values=variants(node).filter(v=>v.type!=='null');
      if(values.length===1)node=values[0];
    }
    if (node?.enum?.length && node.enum.every(v=>typeof v==='string'))
      result[path]=[...node.enum];
  }
  return result;
}

// Keep public semantics outside the runtime contract digest. They describe
// provider populations, not recipes, account options or observed values.
const meanings=new Map([
  ['sentry/pre_deploy_baseline_snapshot',{
    minimumTotal:'Lower bound across selected manifest projects.',
    exactTotal:'Unresolved issues in the selected manifest. Zero is exact. Null if any selected count is unknown or a lower bound.',
    excludedProjects:'Release projects outside the selection. Always null with a supplied manifest. Available only with release discovery.',
    releaseExactTotal:'All release projects. Always null with a supplied manifest. Requires release discovery, no exclusions and exact counts.',
    'projects[].basis':'Whether a project count is exact, a lower bound or unmapped.',
    'projects[].comparison':'Issue count compared with the configured limit. Unknown if there is insufficient evidence.',
  }],
  ['supabase/fleet_cost_audit',{
    decision:'Compared means complete statements and budget coverage with charge lines. Empty means complete without lines. Partial means incomplete coverage.',
    duplicateLines:'Repeated identical lines are deduplicated before comparison.',
    'reconciliation.totalDeltaMinor':'Signed gross change including unassigned charges. The sum of assigned and unassigned changes.',
    'reconciliation.assignedDeltaMinor':'Signed change in charges assigned to all projects.',
    'reconciliation.unassignedDeltaMinor':'Signed change in charges without a project.',
    'projects[].budgetMinor':'Current budget in minor units. Zero is a valid budget.',
    'projects[].overMinor':'Positive excess over budget or zero. Null for missing budget or incomplete current charges.',
    'categories[].deltaMinor':'Signed change within a project and category. Multiple categories may share a project.',
  }],
]);

// The existing flat field index erases null branches. Follow nullable
// parents as well, so a nullable object marks its child paths too.
function nullablePaths(root,fields) {
  const result=new Set();
  function visit(node,path,nullable) {
    if(!node) return;
    const variants=node.anyOf??node.oneOf;
    if(variants) {
      const possible=nullable||variants.some(v=>v.type==='null');
      for(const child of variants) visit(child,path,possible);
    }
    if((nullable||node.type==='null')&&Object.hasOwn(fields,path)&&fields[path]!=='array') result.add(path);
    if(node.items) visit(node.items,path+'[]',nullable);
    for(const [name,child] of Object.entries(node.properties??{}))
      visit(child,path?path+'.'+name:name,nullable);
  }
  visit(root,'',false);
  return [...result].sort();
}

// Snapshot of the catalog projection at 0f1a976 for replaying recorded
// discovery responses. New sessions use catalogEntry below.
export function historicalCatalogEntry(id) {
  const contracts=diagnosticContracts();
  if (id===undefined) return {sources:[...contracts.keys()].sort(),capabilities:[...portable.keys()]};
  if (portable.has(id)) return structuredClone(portable.get(id));
  const contract=contracts.get(id);
  if (!contract) throw TypeError('unknown_source');
  const {fields}=diagnosticFields([id])[id];
  return {source:id,input:structuredClone(contract.input),allowedValues:allowedValues(contract.answer,fields),
    nullableFields:nullablePaths(contract.answer,fields),fieldNotes:{...meanings.get(id)},
    fields:Object.fromEntries(Object.entries(fields).filter(([,type])=>type!=='array'))};
}

// An answer union might expose currency in only some variants. Accept a
// casing contract only if every non-null currency property agrees.
function variants(node) {
  return (node?.anyOf??node?.oneOf)?.flatMap(variants)??[node];
}
function currencyFormat(id) {
  if(portable.has(id)) {
    const {profile,role}=portable.get(id);
    if(profile==='focus') return 'uppercase';
    if(profile==='payments'||role==='revenue') return 'BRL';
    return;
  }
  const patterns=new Set(variants(diagnosticContracts().get(id).answer)
    .flatMap(node=>variants(node.properties?.currency))
    .filter(node=>node && node.type!=='null').map(node=>node.pattern));
  if(patterns.size!==1) return;
  if(patterns.has('^[a-z]{3}$')) return 'lowercase';
  if(patterns.has('^[A-Z]{3}$')) return 'uppercase';
}

export function catalogEntry(id) {
  const entry=historicalCatalogEntry(id);
  if(!entry.fields) return entry;
  if(portable.has(id)) {
    entry.fieldNotes={
      synthetic:'Evidence provenance. Synthetic data may model a production environment. Require false only when real observations are mandatory.',
    };
    if(entry.fields.environment)
      entry.fieldNotes.environment='Deployment environment. Independent of whether the evidence is synthetic.';
  }
  if(entry.fields.currency==='string') {
    const format=currencyFormat(id);
    if(format) {
      entry.currencyFormat=format;
      entry.fieldNotes.currency=format==='BRL'?'Fixed BRL currency in Brazilian centavos.':
        'Three '+format+' ASCII letters, e.g. '+(format==='uppercase'?'USD':'usd')+'. Literal predicates use this casing. No foreign exchange conversion.';
    }
  }
  return entry;
}

// Keep the original projection reproducible for recorded prompt hashes.
// New authoring clients also need the literal domains of nullable strings.
export function authoringEntry(id){
  const entry=catalogEntry(id);
  if(entry.fields&&!portable.has(id))
    entry.allowedValues=allowedValues(diagnosticContracts().get(id).answer,entry.fields,true);
  return entry;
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
