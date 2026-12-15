// Opt-in authoring tools for one local pilot session. Only public catalog
// metadata crosses the discovery boundary. No prompt or ranking input.
import {z} from 'zod';
import {isDeepStrictEqual as same} from 'node:util';
import {checkConstraints} from './constraints.mjs';
import {describeAvailability,checkAvailability} from './availability.mjs';
import {pagedSession} from './pagination.mjs';
import {authoringSelection,preparePilot} from './registry.mjs';
import {authoringSchema} from './authoring.mjs';
import {parseDeclaration} from './declaration.mjs';
import {catalogEntry} from '../catalog/diagnostics.mjs';
import {portable} from '../catalog/portable.mjs';
import {relation} from '../catalog/relations.mjs';
import {compilerIssue} from '../planner/diagnostics.mjs';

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

// Operator opt-in. Publish only contract flags, never connection settings,
// filenames, balances or values inferred from the question or result.
function declaredModes(config,sources) {
  if(config.publishDataModes!==true) return {};
  const {host}=config;
  const result={};
  for(const id of sources) {
    const profile=portable.get(id)?.profile;
    if(profile) {
      const synthetic=host.measurements?.[profile]?.synthetic;
      if(typeof synthetic==='boolean') result[id]={synthetic};
    } else {
      const live=host.sources?.find(s=>s.id===id)?.options?.live;
      if(typeof live==='boolean'&&catalogEntry(id).fields.live==='boolean') result[id]={live};
    }
  }
  return result;
}

export function discovery(scopes,guides=new Map(),{historical=false}={}) {
  const {tools,add}=registry(),scope=z.string().min(1).max(64);
  let accepted;
  add('list_scopes','List authorized datasets, event streams and diagnostic sources. No provider reads.',{},()=>({
    scopes:[...scopes].map(([scope,config])=>{
      const {entity,streams,sources}=authoringSelection(config.host);
      if(sources) {
        const modes=declaredModes(config,sources);
        return {scope,sources,...Object.keys(modes).length?{modes}:{}};
      }
      const {capabilities,total}=relation(entity,streams);
      return {scope,entity,streams,capabilities,total};
    }),
  }));
  // A catalog request without a scope must not mix different workspaces.
  const sole=scopes.size===1?scopes.values().next().value:undefined;
  const entry=(config,id)=>({...catalogEntry(id),...describeAvailability(config,id)});
  add('catalog','Browse all public source IDs or inspect selected IDs for field paths, types, values and semantics. Optional fields may be absent. Never require unavailable fields unless mandatory, then report the gap. Supply scope for availability in multiple workspaces.',
    {scope:scope.optional(),sources:z.array(z.string().min(1).max(128)).min(1).max(6).optional()},
    ({scope,sources})=>{
      const config=scope?scopes.get(scope):sole;
      if(scope&&!config) return {error:'unavailable_scope'};
      return sources?{entries:sources.map(id=>entry(config,id))}:catalogEntry();
    });
  add('query_schema','Read the declaration grammar for a scope and operation. Correlate ordered events or compose diagnostic tables. Host-bound arguments can be omitted.',
    {scope,operation:z.enum(['compose','correlate'])},({scope,operation})=>({
      schema:authoringSchema(scopes.get(scope).host,operation,{historical}),
    }));
  if(guides.size) add('read_skill','Read an optional public usage guide.',
    {name:z.enum([...guides.keys()])},({name})=>({guide:guides.get(name)}));
  const declaration=z.record(z.string(),z.unknown());
  const digest=z.string().regex(/^[a-f0-9]{64}$/);
  let closed=false,local=false,binding;

  // A repair can edit projection, filters, inputs or timing. It cannot change
  // the selected population, drop prerequisites or bypass a live-data guard.
  function compatible(before,after) {
    if(before.operation!==after.operation) return false;
    if(before.operation==='correlate') return before.by===after.by&&same(before.use,after.use);
    return before.from.length===after.from.length&&before.from.every(step=>{
      const next=after.from.find(s=>s.as===step.as);
      if(!next||next.source!==step.source||!same(step.args,next.args)) return false;
      const keep=(key,rule)=>next[key]?.some(candidate=>same(candidate,rule));
      return (step.require??[]).every(rule=>keep('require',rule))&&
        (step.where??[]).filter(rule=>['synthetic','live','currency'].includes(rule.field))
          .every(rule=>keep('where',rule));
    });
  }

  function pin(scope,raw) {
    if(closed) return {error:'session_closed'};
    const config=scopes.get(scope);
    if(!config||(accepted&&binding!==config)) return {error:'unavailable_scope'};
    const spec=parseDeclaration(JSON.stringify(raw));
    if(!['compose','correlate'].includes(spec.operation)||['plan','intent','capabilities','digest','contracts'].some(k=>Object.hasOwn(spec,k)))
      return {error:'declaration_required'};
    const {host,reads,deps}=config;
    // An independent consumer contract cannot be dropped by a model revision.
    const expected=accepted?.saved.intent.output??config.expectedOutput;
    if(expected&&spec.operation==='compose') {
      if(spec.output&&!same(expected,spec.output)) return {error:'output_contract_changed',
        hint:'Keep the original output contract or omit output to inherit it.'};
      spec.output=expected;
    }
    const planned=preparePilot(host,spec,reads,deps);
    if(!planned.plan.ready) return {error:'unavailable_plan'};
    const saved=planned.save();
    if(config.publishDataModes===true&&spec.operation==='compose') {
      const modes=declaredModes(config,saved.intent.from.map(s=>s.source));
      for(const {as,source,require=[],where=[]} of saved.intent.from) {
        for(const {field,value} of [...require,...where]) {
          const known=modes[source]?.[field];
          if(typeof known==='boolean'&&typeof value==='boolean'&&value!==known)
            return {error:'unavailable_data_mode',as,field,available:known,
              hint:'This scope cannot supply the requested mode. If that mode is mandatory, stop.'};
        }
      }
    }
    if(config.expectedOutput&&spec.operation==='compose'&&!same(saved.intent.output,config.expectedOutput))
      return {error:'output_contract_changed'};
    const issue=checkConstraints(config,saved.intent)??checkAvailability(config,saved.intent);
    if(issue) return issue;
    const previous=accepted?.saved;
    if(previous) {
      if(saved.digest===previous.digest) return {error:'unchanged_query',digest:saved.digest};
      if(!compatible(previous.intent,saved.intent)) return {error:'revision_changes_scope_or_guard',
        hint:'Keep the original sources, aliases, arguments and prerequisites. A different scope requires a new session.'};
    }
    const prepared=preparePilot(host,saved,reads,deps);
    if(!prepared.plan.ready) return {error:'unavailable_plan'};
    // Each execution session owns its read budget. Reopening an online plan
    // could silently allocate a fresh allowance.
    const offline=(prepared.plan.maxProviderReads??prepared.plan.providerReads)===0;
    if(previous&&!offline) return {error:'revision_requires_local_plan'};

    // Compile and bind fully before invalidating old cursors and report IDs.
    const session=pagedSession(prepared.open(),saved);
    accepted?.session.close();
    accepted={scope,saved,session};
    binding=config;
    local=offline;
    return {saved:true,digest:saved.digest,...previous?{previousDigest:previous.digest}:{}};
  }

  add('save_query','Compile the first declaration. Returns its digest and exposes execution tools. Use revise_query for a local correction.',
    {scope,declaration},({scope,declaration})=>accepted?
      {error:'already_saved',digest:accepted.saved.digest,hint:'Use revise_query with the current digest and a corrected declaration.'}:
      pin(scope,declaration));
  add('revise_query','Replace a local query using its current digest and a complete corrected declaration. Keep sources and prerequisites. On success run the new summary before paging. Failure preserves the previous plan.',
    {digest,declaration},({digest,declaration})=>{
      if(!accepted) return {error:'save_required'};
      if(accepted.saved.digest!==digest) return {error:'stale_digest',hint:'Use the digest returned by the latest successful save or revision.'};
      if(!local) return {error:'revision_requires_local_plan',hint:'A provider read budget cannot be reset. Start a new authorized session.'};
      return pin(accepted.scope,declaration);
    });
  return {tools,get accepted(){return accepted;},close(){closed=true;accepted?.session.close();}};
}

// One trusted, local collection of saved compositions. Never accept a path,
// provider preference or plan from the caller. Revalidate on open, before I/O.
export function savedLibrary({host,reads,deps,expectedOutput},plans,{completion=true}={}) {
  const {tools,add}=registry();
  const available=new Map();
  for(const plan of plans) {
    if(plan?.intent?.operation!=='compose'||!(/^[a-f0-9]{64}$/).test(plan.digest))
      throw TypeError('invalid_saved_plan');
    available.set(plan.digest,structuredClone(plan));
  }
  let accepted,selected,blocked,closed=false;
  add('list_saved','List saved queries by digest, source contracts, input definitions and projected columns.',{},()=>({
    queries:(selected?[selected]:[...available.keys()].sort()).map(digest=>{
      const {from,select,inputs}=available.get(digest).intent;
      return {digest,sources:[...new Set(from.map(s=>s.source))],inputs:inputs??{},columns:Object.keys(select)};
    }),
  }));
  add('open_saved','Choose one saved query for this session. On success call smart_query_saved. On a terminal error report the issue and stop. Never substitute another plan.',
    {digest:z.string().regex(/^[a-f0-9]{64}$/)},({digest})=>{
      if(closed) return {error:'session_closed',terminal:true};
      if(blocked) return structuredClone(blocked);
      if(accepted) return {error:'already_open',digest:selected};
      const saved=available.get(digest);
      if(!saved) return {error:'unknown_digest'};

      // Commit to the first listed digest before inspecting current bindings.
      // Keep the failure on exceptions as well as unsuccessful resolutions.
      selected=digest;
      blocked={error:'unavailable_plan',digest,terminal:true,
        hint:'Report the missing prerequisite and stop. No query ran. A new selection needs a new session.'};
      try {
        if(expectedOutput&&!same(saved.intent.output,expectedOutput)) {
          blocked.issues=[{reason:'output_contract_changed'}];
          return structuredClone(blocked);
        }
        const prepared=preparePilot(host,saved,reads,deps);
        if(!prepared.plan.ready) {
          const {issues=[],missing=[]}=prepared.plan;
          blocked.issues=issues.map(({source,reason})=>({source,reason}));
          for(const source of missing) if(!issues.some(issue=>issue.source===source))
            blocked.issues.push({source,reason:'missing_source'});
          if(!blocked.issues.length) blocked.issues.push({reason:'read_budget_required'});
          return structuredClone(blocked);
        }
        accepted={saved,session:pagedSession(prepared.open(),saved,{completion})};
        blocked=undefined;
        return {opened:true,digest};
      } catch {
        blocked.issues=[{reason:'invalid_plan_or_scope'}];
        return structuredClone(blocked);
      }
    });
  return {tools,get accepted(){return accepted;},close(){closed=true;accepted?.session.close();}};
}
