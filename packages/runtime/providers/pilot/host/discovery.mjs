// Opt-in authoring tools for one local pilot session. Only public catalog
// metadata crosses the discovery boundary. No prompt or ranking input.
import {z} from 'zod';
import {authoringSelection,preparePilot} from './registry.mjs';
import {authoringSchema} from './authoring.mjs';
import {parseDeclaration} from './declaration.mjs';
import {catalogEntry} from '../catalog/diagnostics.mjs';
import {relation} from '../catalog/relations.mjs';
import {compilerIssue} from '../planner/diagnostics.mjs';

export function discovery(scopes,guides=new Map()) {
  const tools=new Map(),scope=z.string().min(1).max(64);
  let accepted;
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
      schema:authoringSchema(scopes.get(scope).host,operation),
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
      const planned=preparePilot(host,spec,reads,deps);
      if(!planned.plan.ready) return {error:'unavailable_plan'};
      const saved=planned.save();
      const prepared=preparePilot(host,saved,reads,deps);
      if(!prepared.plan.ready) return {error:'unavailable_plan'};
      accepted={scope,saved,session:prepared.open()};
      return {saved:true,digest:saved.digest};
    });
  return {tools,get accepted(){return accepted;},close(){accepted?.session.close();}};
}
