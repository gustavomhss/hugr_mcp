import {z} from 'zod';
import {bindPilot} from './index.mjs';
import {queryStreams,sourcesFor} from '../catalog/relations.mjs';
import {expectations,reviewIntent} from './review.mjs';
import {compileProjection} from '../planner/compose.mjs';

// Public filters are part of the choice. Bindings, diagnostic arguments,
// files and observations stay out of the directory.
function describe({digest,intent}){
  const {sources,filters,join,output}=reviewIntent({intent,digest});
  return {sources,inputs:intent.inputs??{},columns:Object.keys(intent.select),join,
    coverage:output.coverage,pageSize:output.pageSize,...output.auditKeys?{auditKeys:true}:{},
    expectMetrics:filters.flatMap(f=>f.metric?[f.metric]:[]),
    filters:filters.map(f=>f.kind+' '+(f.meaning?f.meaning+' ('+f.unit+')':f.test))};
}

// Validate against the public contracts before advertising a card. The
// selected plan is checked again on the actual binding before collection.
function orderedCard(plan){
  const {by,sequence,outcome,groupBy,output}=plan.intent;
  const streams=queryStreams(plan.intent);
  const host=bindPilot({selected:sourcesFor(by,streams),deferred:true,entity:by,streams});
  if(host.reuse(plan).status!=='ready')throw TypeError('invalid_saved_plan');
  return {by,sequence,outcome,groupBy,columns:output.fields??[],view:output.view,
    sources:plan.capabilities.map(({source})=>({source})),...output.limit?{pageSize:output.limit}:{}};
}

export function registerSaved(add,library,plans){
  const ordered=plans[0]?.intent.operation==='correlate';
  const byDigest=new Map(plans.map(p=>[p.digest,p]));
  const cards=new Map(),columns=new Set(),sources=new Set();
  for(const digest of [...byDigest.keys()].sort()){
    const plan=byDigest.get(digest);
    const card=ordered?orderedCard(plan):describe(compileProjection(plan).saved);
    for(const name of card.columns)columns.add(name);
    for(const {source} of card.sources)sources.add(source);
    cards.set(digest,card);
  }
  const options=s=>s.size?z.enum([...s].sort()):z.string().min(1);
  const seen=new Set();
  let closed=false,busy=false,locked,report,failed;
  const streams=new Map();
  const guard=fn=>async(args,signal=new AbortController().signal)=>{
    if(closed||signal.aborted)return {error:'session_closed',terminal:true};
    if(busy)return {error:'busy'};
    if(failed)return structuredClone(failed);
    busy=true;
    try{return await fn(args,signal);}
    catch{
      failed={error:'report_unavailable',terminal:true};
      library.close();
      return failed;
    }finally{busy=false;}
  };
  add('find_saved',ordered?
    'Search saved event sequences. Use windows for the ordered list of maximum gaps in seconds after the first event. Check events, outcome, grouping and coverage. No exact match means stop.':
    'Start here. Filter by ONE distinctive output column or source. If nextOffset is null you have all matches for that filter. Check direction, limits and inputs. Stop if no exact match.',
    {...ordered?{windows:z.array(z.int().positive()).min(1).max(16).optional(),
      outcome:options(new Set([...cards.values()].map(c=>c.outcome))).optional()}: {},
      column:options(columns).optional(),source:options(sources).optional(),offset:z.int().nonnegative().optional()},
    guard(({column,source,windows,outcome,offset=0})=>{
      const matching=[...cards].filter(([digest,c])=>(!locked||locked===digest)&&
        (!windows||(windows.length===c.sequence.length-1&&windows.every((n,i)=>n===c.sequence[i+1].withinSeconds)))&&
        (!outcome||c.outcome===outcome)&&(!column||c.columns.includes(column))&&(!source||c.sources.some(s=>s.source===source)));
      const queries=matching.slice(offset,offset+5).map(([digest,card])=>{
        seen.add(digest);
        return {digest,...structuredClone(card)};
      });
      return {queries,total:matching.length,nextOffset:offset+queries.length<matching.length?offset+queries.length:null};
    }));

  // Never accept a caller-provided cursor or a replacement snapshot.
  // Advance only after each validated page. Keep the original page boundaries.
  async function block(stream,signal){
    const state=streams.get(stream);
    const pages=[];
    const {session,saved}=library.accepted;
    const tool=session.tools.get(stream==='rows'?'smart_query_page':'smart_query_audit');
    const limit=Math.max(1,Math.min(4,Math.floor(50/(saved.intent.limit??saved.intent.output.limit))));
    while(pages.length<limit){
      const reply=await tool.invoke({...report.reportId?{reportId:report.reportId}:{},
        ...state.cursor?{cursor:state.cursor}:{}},signal);
      if(reply.isError||closed||signal.aborted)throw Error('page_unavailable');
      const {next,reportId,...page}=reply.structuredContent.findings;
      if(reportId!==report.reportId)throw Error('report_changed');
      pages.push(page);
      if(next===null){streams.delete(stream);break;}
      state.cursor=next;
    }
    state.part++;
    return pages;
  }
  const remaining=()=>Object.fromEntries([...streams].map(([name,state])=>[name,state.part]));
  add('run_saved',ordered?
    'Run one listed digest after checking every step. Read the summary and pages. Continue while remaining.rows exists. Withhold totals on gaps.':
    'Run the exact match once. Copy ONLY names in its expectMetrics into expect[].metric, one per entry. Supply signed comparisons from the question (lt/gt/eq). Use [] if empty. Input values go in inputs alone. A terminal error ends this session. Returns summary and first pages. Follow remaining.rows to the end. Use remaining.audit for source decisions. Partial totals are unknown. Abstain on inconclusive.',
    {digest:z.string().regex(/^[a-f0-9]{64}$/),...ordered?{}:{expect:expectations,inputs:z.record(z.string(),z.unknown()).optional()}},
    guard(async({digest,expect=[],inputs={}},signal)=>{
      if(report)return {error:'already_run',remaining:remaining()};
      if(!seen.has(digest))return {error:'find_first'};
      if(!ordered&&!compileProjection(byDigest.get(digest)).input.safeParse(inputs).success)return {error:'invalid_inputs',required:structuredClone(cards.get(digest).inputs)};
      locked=digest;
      const result=await library.tools.get('open_saved').invoke({digest,expect},signal);
      if(!result.structuredContent.opened){
        failed=result.structuredContent;
        return structuredClone(failed);
      }
      const tool=library.accepted.session.tools.get('smart_query_saved');
      const reply=await tool.invoke(inputs,signal);
      if(reply.isError||closed||signal.aborted)throw Error('summary_unavailable');
      report=reply.structuredContent.findings;
      if(report.status!=='inconclusive'){
        const count=ordered?Object.entries(report).find(([k])=>k.startsWith('matched'))?.[1]:
          report.matchedRows??report.verifiedRows;
        if(count&&library.accepted.session.tools.has('smart_query_page'))streams.set('rows',{part:1});
        if(report.auditRows)streams.set('audit',{part:1});
      }
      const pages=streams.has('rows')?await block('rows',signal):[];
      const {semantic}=result.structuredContent;
      return {summary:structuredClone(report),pages,remaining:remaining(),...semantic?{semantic}:{}};
    }));
  add('next_saved','Read the next block of original pages. Supply stream and its part number from remaining. Empty remaining means done. Never add audit records to result totals.',
    {stream:z.enum(['rows','audit']),part:z.int().positive()},guard(async({stream,part},signal)=>{
      if(!report)return {error:'run_first'};
      if(streams.get(stream)?.part!==part)return {error:'invalid_part',remaining:remaining()};
      const pages=await block(stream,signal);
      return {stream,part,pages,remaining:remaining()};
    }));
  return ()=>{closed=true;streams.clear();report=undefined;library.close();};
}
