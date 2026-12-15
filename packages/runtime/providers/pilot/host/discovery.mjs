// Opt-in authoring tools for one local pilot session. Only public catalog
// metadata crosses the discovery boundary. No prompt or ranking input.
import {z} from 'zod';
import {registerSaved} from './reuse.mjs';
import {digest as fingerprint} from '../planner/index.mjs';
import {isDeepStrictEqual as same} from 'node:util';
import {describeMeasurements,measurementIndex} from '../catalog/measurements.mjs';
import {reviewIntent,checkIntent,expectations} from './review.mjs';
import {semanticReview} from './semantic.mjs';
import {composeDraft} from './draft.mjs';
import {composeGuide,compactReview} from './compact.mjs';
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

function registry(all) {
  const tools=new Map();
  const add=(name,description,shape,run)=>{
    const input=z.strictObject(shape);
    const {$schema,...inputSchema}=z.toJSONSchema(input,{io:'input'});
    tools.set(name,{descriptor:{name,description,inputSchema},async invoke(args,signal){
      let data;
      try { data=await run(input.parse(args),signal); }
      catch(error) { data=compilerIssue(error,{all})??{error:'invalid_or_unavailable'}; }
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

// A single operator-selected diagnostic workspace needs no scope selection.
// Keep the exact same pin, revision, review and execution lifecycle.
export function composeWorkspace(config,guides=new Map(),{drafts=false}={}){
  const {sources}=authoringSelection(config.host);
  if(!sources?.length)throw TypeError('diagnostic_workspace_required');
  return authoring(new Map([['workspace',config]]),guides,{compact:true,drafts},sources);
}

export function discovery(scopes,guides=new Map(),options={}) {
  return authoring(scopes,guides,options);
}

function authoring(scopes,guides,{historical=false,compact=false,drafts=false,review=false,retryExpectations=true},bound) {
  // Mixed and event-only hosts retain the full authoring interface.
  if(compact){
    review=true;
    compact=[...scopes.values()].every(c=>!!authoringSelection(c.host).sources);
  }
  const {tools,add}=registry(compact&&!historical),scope=z.string().min(1).max(64);
  let accepted;
  if(!bound)add('list_scopes','List authorized datasets, event streams and diagnostic sources. No provider reads.',{},()=>({
    scopes:[...scopes].map(([scope,config])=>{
      const {entity,streams,sources}=authoringSelection(config.host);
      if(sources) {
        const modes=declaredModes(config,sources);
        return {scope,sources,...review?{measurements:measurementIndex(sources)}:{},...Object.keys(modes).length?{modes}:{}};
      }
      const {capabilities,total}=relation(entity,streams);
      return {scope,entity,streams,capabilities,total};
    }),
  }));
  // A catalog request without a scope must not mix different workspaces.
  const sole=scopes.size===1?scopes.values().next().value:undefined;
  const entry=(config,id)=>{
    const source=catalogEntry(id);
    return {...review?describeMeasurements(source):source,...describeAvailability(config,id)};
  };
  if(bound){
    const index=measurementIndex(bound);
    const description='Start here. Pick up to six source IDs together from the enum. Get fields, semantics and the complete compose guide. Named measurements: '+JSON.stringify(index);
    const option=drafts?{draft:z.boolean().optional().describe('Include an editable starter. Choose a portable measurement or two to six sources. Replace sample columns and add requested keys and rules. Submit only the completed declaration.')}:{};
    add('catalog',description,{sources:z.array(z.enum(bound)).min(1).max(6),...option},({sources,draft})=>({
      entries:sources.map(id=>entry(sole,id)),modes:declaredModes(sole,sources),compose:composeGuide,
      ...draft?{draft:composeDraft(sources)}:{},
    }));
  }else{
    add('catalog',compact?'Inspect up to six sources together. Includes the compose grammar, fields and signed metrics. Start with list_scopes.':'Browse all public source IDs or inspect selected IDs for field paths, types, values and semantics. Optional fields may be absent. Never require unavailable fields unless mandatory, then report the gap. Supply scope for availability in multiple workspaces.',
      {scope:scope.optional(),sources:z.array(z.string().min(1).max(128)).min(1).max(6).optional()},
      ({scope,sources})=>{
        const config=scope?scopes.get(scope):sole;
        if(scope&&!config) return {error:'unavailable_scope'};
        return sources?{entries:sources.map(id=>entry(config,id)),...compact?{compose:composeGuide}:{}}:catalogEntry();
      });
    add('query_schema',compact?'Full canonical schema for advanced cases or correlation. The catalog already covers ordinary compositions.':'Read the declaration grammar for a scope and operation. Correlate ordered events or compose diagnostic tables. Host-bound arguments can be omitted.',
      {scope,operation:z.enum(['compose','correlate'])},({scope,operation})=>({
        schema:authoringSchema(scopes.get(scope).host,operation,{historical}),
      }));
  }
  if(guides.size) add('read_skill',compact?'Optional. Read only the guide for your current operation. The catalog includes the short compose guide.':'Read an optional public usage guide.',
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

  let pending;
  function pin(scope,raw,confirmation) {
    pending=undefined;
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
      if(compact&&spec.output&&typeof spec.output==='object'&&!Array.isArray(spec.output)){
        for(const k of ['fields','maxRows'])if(expected[k]!==undefined&&!Object.hasOwn(spec.output,k))spec.output[k]=expected[k];
      }
      if(spec.output&&!same(expected,spec.output)) return {error:'output_contract_changed',
        hint:'Keep the original output contract or omit output to inherit it.'};
      spec.output=expected;
    }
    const planning=compact?{...deps,inferKeys:true,...!expected?{inferOutput:true}:{}}:deps;
    const planned=preparePilot(host,spec,reads,planning);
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
    const semantic=config.userIntent===undefined?undefined:semanticReview(saved,config.userIntent);
    if(semantic?.blocked)return {error:'intent_mismatch',semantic};
    const prepared=preparePilot(host,saved,reads,semantic?{...deps,semanticReview:true}:deps);
    if(!prepared.plan.ready) return {error:'unavailable_plan'};
    // Each execution session owns its read budget. Reopening an online plan
    // could silently allocate a fresh allowance.
    const offline=(prepared.plan.maxProviderReads??prepared.plan.providerReads)===0;
    if(previous&&!offline) return {error:'revision_requires_local_plan'};

    if(saved.intent.operation==='compose'){
      if(config.expectedComparisons){
        const conflict=checkIntent(saved,config.expectedComparisons);
        if(conflict)return conflict;
      }
      if(review){
        // Equal declarations in different scopes share a saved digest. Bind
        // confirmation to the workspace when the host offers multiple scopes.
        const ticket=scopes.size>1?fingerprint([scope,saved.digest]):saved.digest;
        if(!confirmation){
          const preview=reviewIntent(saved);
          if(semantic)preview.semantic=semantic;
          const metrics=preview.filters.flatMap(f=>f.metric?[f.metric]:[]);
          pending={scope,raw:structuredClone(raw),digest:ticket,metrics};
          if(compact)return {saved:false,review:{...compactReview(preview),digest:ticket,scope},
            confirmMetrics:metrics,hint:'Check against the question. Call confirm_query with this digest and expect ONLY for confirmMetrics. Use [] when empty. To correct a draft, call preview_query again.'};
          return {saved:false,review:{...preview,digest:ticket,...scopes.size>1?{scope}:{}},
            hint:'Review the formula and examples against the question. If wrong, resubmit the corrected declaration. Otherwise call confirm_query with the review digest and expected comparisons for every named metric. Use [] if none.'};
        }
        if(confirmation.digest!==ticket)return {error:'stale_review'};
        const conflict=checkIntent(saved,confirmation.expect);
        if(conflict)return conflict;
      }
    }

    // Compile and bind fully before invalidating old cursors and report IDs.
    const session=pagedSession(prepared.open(),saved);
    accepted?.session.close();
    accepted={scope,saved,session};
    binding=config;
    local=offline;
    return {saved:true,digest:saved.digest,...semantic?{semantic}:{},...previous?{previousDigest:previous.digest}:{}};
  }

  if(review)add('confirm_query','Save the current preview after checking the question. For each named metric, give its expected op and value in the metric direction (positive means the stated increase), independent of the raw provider sign. Omit filters with no metric. For an input use {input:name} or {input:name,negate:true}. After a mismatch resubmit the declaration.',
    {digest,expect:expectations},args=>{
      if(closed)return {error:'session_closed'};
      if(!pending||pending.digest!==args.digest)return {error:'stale_review'};
      const draft=pending;
      const result=pin(draft.scope,draft.raw,args);
      // A missing or surplus name can be corrected against exactly this
      // preview. A contradictory comparison still requires a fresh preview.
      if(retryExpectations&&['unexpected_expectation','missing_expectation'].includes(result.error)){
        pending=draft;
        return {...result,metrics:draft.metrics,
          hint:'Retry confirm_query with this digest. Include only the listed metric names, once per occurrence. Check their directions against the original question.'};
      }
      return result;
    });
  if(compact){
    add('preview_query','Preview a complete declaration with the grammar from catalog. Repeat to fix a draft. After confirmation, revisions require the current saved digest and the original scope.',
      {...bound?{}:{scope},declaration,digest:digest.optional()},args=>{
        const selectedScope=bound?'workspace':args.scope;
        if(Boolean(accepted)!==Boolean(args.digest)||accepted&&args.digest!==accepted.saved.digest)
          return {error:'stale_digest',hint:'Omit digest for drafts. Revisions require the last confirmed digest.'};
        if(accepted&&!local)return {error:'revision_requires_local_plan'};
        if(accepted&&accepted.scope!==selectedScope)return {error:'unavailable_scope'};
        return pin(selectedScope,args.declaration);
      });
  }else{
    add('save_query',review?'Compile and preview a composition before saving. Inspect all comparisons. Correct mistakes with save_query again or accept with confirm_query. Ordered correlations save directly.':'Compile the first declaration. Returns its digest and exposes execution tools. Use revise_query for a local correction.',
      {scope,declaration},({scope,declaration})=>accepted?
        {error:'already_saved',digest:accepted.saved.digest,hint:'Use revise_query with the current digest and a corrected declaration.'}:
        pin(scope,declaration));
    add('revise_query',review?'Preview a complete local correction with the current saved digest. Confirm a composition with confirm_query. Keep sources and prerequisites.':'Replace a local query using its current digest and a complete corrected declaration. Keep sources and prerequisites. On success run the new summary before paging. Failure preserves the previous plan.',
      {digest,declaration},({digest,declaration})=>{
        if(!accepted) return {error:'save_required'};
        if(accepted.saved.digest!==digest) return {error:'stale_digest',hint:'Use the digest returned by the latest successful save or revision.'};
        if(!local) return {error:'revision_requires_local_plan',hint:'A provider read budget cannot be reset. Start a new authorized session.'};
        return pin(accepted.scope,declaration);
      });
  }
  return {tools,get accepted(){return accepted;},close(){closed=true;pending=undefined;accepted?.session.close();}};
}

// One trusted, local collection of saved compositions. Never accept a path,
// provider preference or plan from the caller. Revalidate on open, before I/O.
export function savedLibrary(config,plans,options={}) {
  return librarySession(config,plans,options,'compose');
}

function librarySession({host,reads,deps,expectedOutput,expectedComparisons,userIntent},plans,{completion=true,review=false,verifySelection=review},operation) {
  const {tools,add}=registry();
  const available=new Map();
  for(const plan of plans) {
    if(plan?.intent?.operation!==operation||!(/^[a-f0-9]{64}$/).test(plan.digest))
      throw TypeError('invalid_saved_plan');
    available.set(plan.digest,structuredClone(plan));
  }
  let accepted,selected,blocked,closed=false;
  if(operation==='compose')add('list_saved','List saved queries by digest, source contracts, input definitions and projected columns.',{},()=>({
    queries:(selected?[selected]:[...available.keys()].sort()).map(digest=>{
      const {from,select,inputs}=available.get(digest).intent;
      const item={digest,sources:[...new Set(from.map(s=>s.source))],inputs:inputs??{},columns:Object.keys(select)};
      if(review){
        const {filters}=reviewIntent(available.get(digest));
        item.comparisons=filters.filter(f=>f.meaning).map(f=>f.meaning+' ('+f.unit+')');
      }
      return item;
    }),
  }));
  add('open_saved',verifySelection?'Choose only a query whose comparisons match the question. Include expect with every requested named metric in the direction asked, using the exact alias.metric and op lt, gt or eq. Use [] for no named comparisons. If none match, stop. On success call smart_query_saved. A mismatch closes selection.':'Choose one saved query for this session. On success call smart_query_saved. On a terminal error report the issue and stop. Never substitute another plan.',
    {digest:z.string().regex(/^[a-f0-9]{64}$/),...verifySelection?{expect:expectations}:{}},({digest,expect})=>{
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
        const prepared=preparePilot(host,saved,reads,userIntent===undefined?deps:{...deps,semanticReview:true});
        if(!prepared.plan.ready) {
          const {issues=[],missing=[]}=prepared.plan;
          blocked.issues=issues.map(({source,reason})=>({source,reason}));
          for(const source of missing) if(!issues.some(issue=>issue.source===source))
            blocked.issues.push({source,reason:'missing_source'});
          if(!blocked.issues.length) blocked.issues.push({reason:'read_budget_required'});
          return structuredClone(blocked);
        }
        const semantic=userIntent===undefined?undefined:semanticReview(prepared.save(),userIntent);
        if(semantic?.blocked){
          blocked={error:'intent_mismatch',digest,terminal:true,semantic};
          return structuredClone(blocked);
        }
        for(const checks of [expectedComparisons,verifySelection?expect:undefined]){
          if(checks===undefined)continue;
          const issue=operation==='correlate'?
            (Array.isArray(checks)&&checks.length===0?undefined:{error:'unexpected_expectation'}):
            checkIntent(prepared.save(),checks);
          if(issue){
            blocked.issues=[{reason:issue.error}];
            return structuredClone(blocked);
          }
        }
        accepted={saved,session:pagedSession(prepared.open(),saved,{completion})};
        blocked=undefined;
        return {opened:true,digest,...semantic?{semantic}:{}};
      } catch {
        blocked.issues=[{reason:'invalid_plan_or_scope'}];
        return structuredClone(blocked);
      }
    });
  return {tools,get accepted(){return accepted;},close(){closed=true;accepted?.session.close();}};
}


// Static MCP surface for a trusted collection with public selection criteria.
// The same reviewed library owns the prepared session and read budget.
export function savedWorkspace(config,plans) {
  const copies=Array.from(plans,p=>structuredClone(p));
  const operation=copies[0]?.intent?.operation==='correlate'?'correlate':'compose';
  const library=librarySession(config,copies,{review:true},operation);
  const {tools,add}=registry();
  const close=registerSaved(add,library,copies);
  return {tools,close,get selected(){return library.accepted?.saved.digest;}};
}
