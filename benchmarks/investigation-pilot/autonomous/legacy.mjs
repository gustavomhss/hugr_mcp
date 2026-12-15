// Historical wire protocol at 0f1a976, only for reproducing frozen
// autonomous/ and wide/ traces. Current experiments use pilot/host/discovery.
import {createRequire} from 'node:module';
const {z}=createRequire(new URL('../../../packages/runtime/package.json',import.meta.url))('zod');
import {historicalProjection} from '../../../packages/runtime/providers/pilot/planner/compose.mjs';
import {authoringSelection,preparePilot} from '../../../packages/runtime/providers/pilot/host/registry.mjs';
import {authoringSchema} from '../../../packages/runtime/providers/pilot/host/authoring.mjs';
import {parseDeclaration} from '../../../packages/runtime/providers/pilot/host/declaration.mjs';
import {historicalCatalogEntry as catalogEntry} from '../../../packages/runtime/providers/pilot/catalog/diagnostics.mjs';
import {relation} from '../../../packages/runtime/providers/pilot/catalog/relations.mjs';
import {compilerIssue} from '../../../packages/runtime/providers/pilot/planner/diagnostics.mjs';

function registry() {
  const tools=new Map();
  const add=(name,description,shape,run)=>{
    const input=z.strictObject(shape);
    const {$schema,...inputSchema}=z.toJSONSchema(input,{io:'input'});
    tools.set(name,{descriptor:{name,description,inputSchema},async invoke(args){
      let data;
      try { data=run(input.parse(args)); }
      catch(error) { data=compilerIssue(error)??{error:'invalid_or_unavailable'}; }
      return {content:[{type:'text',text:JSON.stringify(data)}],structuredContent:data};
    }});
  };
  return {tools,add};
}

export function discovery(scopes,guides=new Map()) {
  const {tools,add}=registry(),scope=z.string().min(1).max(64);
  let accepted;
  add('list_scopes','List authorized datasets, event streams and diagnostic sources. No provider reads.',{},()=>({
    scopes:[...scopes].map(([scope,{host}])=>{
      const {entity,streams,sources}=authoringSelection(host);
      if(sources) return {scope,sources};
      const {capabilities,total}=relation(entity,streams);
      return {scope,entity,streams,capabilities,total};
    }),
  }));
  add('catalog','Browse all public source IDs or inspect selected IDs for field paths, types, values and semantics. Local bindings stay private.',
    {sources:z.array(z.string().min(1).max(128)).min(1).max(6).optional()},
    ({sources})=>sources?{entries:sources.map(id=>catalogEntry(id))}:catalogEntry());
  add('query_schema','Read the declaration grammar for a scope and operation. Correlate ordered events or compose diagnostic tables. Host-bound arguments can be omitted.',
    {scope,operation:z.enum(['compose','correlate'])},({scope,operation})=>({
      schema:authoringSchema(scopes.get(scope).host,operation,{historical:true}),
    }));
  if(guides.size) add('read_skill','Read an optional public usage guide.',
    {name:z.enum([...guides.keys()])},({name})=>({guide:guides.get(name)}));
  add('save_query','Compile a JSON declaration and pin one immutable query in this session. Success makes the saved query execution tools available. Does not collect data.',
    {scope,declaration:z.record(z.string(),z.unknown())},({scope,declaration})=>{
      if(accepted) return {error:'already_saved'};
      const spec=parseDeclaration(JSON.stringify(declaration));
      if(!['compose','correlate'].includes(spec.operation)||['plan','intent','capabilities','digest','contracts'].some(k=>Object.hasOwn(spec,k)))
        return {error:'declaration_required'};
      const {host,reads,deps}=scopes.get(scope);
      const original=spec.operation==='compose'?historicalProjection(spec).saved:spec;
      const planned=preparePilot(host,original,reads,deps);
      if(!planned.plan.ready) return {error:'unavailable_plan'};
      const saved=planned.save();
      const prepared=preparePilot(host,saved,reads,deps);
      if(!prepared.plan.ready) return {error:'unavailable_plan'};
      accepted={scope,saved,session:prepared.open()};
      return {saved:true,digest:saved.digest};
    });
  return {tools,get accepted(){return accepted;},close(){accepted?.session.close();}};
}

// One trusted, local collection of saved compositions. Never accept a path,
// provider preference or plan from the caller. Revalidate on open, before I/O.
export function savedLibrary({host,reads,deps},plans) {
  const {tools,add}=registry();
  const available=new Map();
  for(const plan of plans) {
    if(plan?.intent?.operation!=='compose'||!(/^[a-f0-9]{64}$/).test(plan.digest))
      throw TypeError('invalid_saved_plan');
    available.set(plan.digest,structuredClone(plan));
  }
  let accepted;
  add('list_saved','List saved queries by digest, source contracts, input definitions and projected columns.',{},()=>({
    queries:[...available.keys()].sort().map(digest=>{
      const {from,select,inputs}=available.get(digest).intent;
      return {digest,sources:[...new Set(from.map(s=>s.source))],inputs:inputs??{},columns:Object.keys(select)};
    }),
  }));
  add('open_saved','Open one existing query by digest against current sources. Success exposes its execution tools.',
    {digest:z.string().regex(/^[a-f0-9]{64}$/)},({digest})=>{
      if(accepted) return {error:'already_open'};
      const saved=available.get(digest);
      if(!saved) return {error:'unknown_digest'};
      const prepared=preparePilot(host,saved,reads,deps);
      if(!prepared.plan.ready) return {error:'unavailable_plan',issues:(prepared.plan.issues??[]).map(({source,reason})=>({source,reason}))};
      accepted={saved,session:prepared.open()};
      return {opened:true,digest};
    });
  return {tools,get accepted(){return accepted;},close(){accepted?.session.close();}};
}
