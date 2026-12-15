// Keep the original validated observation and its schema intact. MCP metadata
// describes the next admissible call, without copying row data or handles.
const summaryName='smart_query_saved',pageName='smart_query_page';
const first='Omit cursor on the first page.';
const later='For subsequent pages copy only the previous page’s next into cursor. Never invent a cursor.';
const terminal='Stop on null next, zero matches or an inconclusive report.';
const fail=(error,hint)=>({isError:true,content:[{type:'text',text:JSON.stringify({error,hint})}]});

function blocked(data,saved) {
  // The engine reports guard failures per alias. List candidate paths only.
  // Never echo configured values or imply that every listed predicate failed.
  const checks=[];
  for(const [i,step] of (saved.intent.from??[]).entries()) {
    if(!data.gaps?.includes(step.as+'.guard_failed')) continue;
    checks.push({index:i,fields:step.require.map(g=>g.field)});
    if(checks.length===6) break;
  }
  return {action:'stop',reason:'inconclusive',hint:'Report gaps and withhold a decision. No pages are available.',
    ...checks.length?{checkRequirements:checks}:{}};
}

// Completion covers one report. The client still checks that its declaration
// answered the question and can run another requested input or revision.
const finish=' Answer now from this report if it covers the request. Only run again for a requested change or a concrete mismatch.';
const advice=' Continue while pages remain. At the end, answer within scope or abstain on gaps.';

function completionGuide(guide,covered,partial) {
  if(guide.action!=='stop') return {...guide,completion:'continue'};
  if(partial&&covered) return {...guide,completion:'partial',
    hint:'Report only verified matches and gaps. The overall total is unknown. Inspect smart_query_audit for source row decisions.'};
  if(!covered) return {...guide,completion:'abstain',hint:guide.reason==='inconclusive'?
    guide.hint:'Incomplete evidence. Report the gap and withhold a decision.'};
  const scope=guide.reason==='no_matches'?'Zero matches for this query.':'Report complete.';
  return {...guide,completion:'answer',hint:scope+finish};
}

export function pagedSession(session,saved,{completion=true}={}) {
  const tools=new Map(session.tools);
  const paged=tools.has(pageName);
  if(!paged&&(!completion||!tools.has(summaryName))) return session;
  const dynamic=!!tools.get(pageName)?.descriptor.inputSchema.properties.reportId;
  const reference=dynamic?' Include the current summary’s reportId on every page.':'';
  const begin=first+reference;
  let guidance,reportId,cursor,busy=false,closed=false;
  let covered,expected,read,partial;
  const close=()=>{
    closed=true;
    session.close();
    guidance=reportId=cursor=undefined;
  };
  for(const name of paged?[summaryName,pageName]:[summaryName]) {
    const tool=tools.get(name);
    const page=name===pageName;
    const description=!paged?tool.descriptor.description+' This summary is the final report. Answer within scope or abstain on gaps.':
      tool.descriptor.description+' '+(page?
      'Call smart_query_saved before reading pages. '+begin+' '+later:
      'Run this first. Use smart_query_page for matches. '+begin)+' '+terminal+(completion?advice:'');
    tools.set(name,{...tool,descriptor:{...tool.descriptor,description},async invoke(args,signal){
      if(closed) return fail('session_closed','Use the active query session.');
      if(busy) return fail('busy','Wait for the previous call to finish.');
      if(page) {
        if(!guidance) return fail('summary_required','Run smart_query_saved first.');
        if(guidance.action==='stop') return fail(guidance.reason,guidance.hint);
        if(args?.reportId!==reportId) return fail('invalid_report',dynamic?
          'Copy reportId from the current summary.':'Omit reportId for this query.');
        if(args?.cursor!==cursor) return fail('invalid_cursor',cursor?later:begin);
      }
      busy=true;
      try {
        const reply=await tool.invoke(args,signal);
        if(closed) return fail('session_closed','Use the active query session.');
        if(reply.isError) return reply;
        const data=reply.structuredContent.findings;
        if(page) {
          cursor=data.next;
          if(completion) {
            read+=data.returned;
            covered&&=data.complete===!partial&&data.returned===data.rows.length&&
              data.total===(partial?null:expected)&&(cursor!==null?read<expected:read===expected);
          }
          guidance=cursor===null?{action:'stop',reason:'end_of_report',hint:'All pages were read. Stop paging.'}:
            {action:'next',hint:later+reference};
        } else if(!guidance||data.reportId!==reportId) {
          reportId=data.reportId;
          cursor=undefined;
          partial=data.status==='partial'&&Number.isSafeInteger(data.verifiedRows)&&data.verifiedRows>=0&&
            data.matchedRows===null&&!!data.gaps?.length;
          const count=partial?data.verifiedRows:Object.entries(data).find(([key])=>key.startsWith('matched'))?.[1];
          if(completion) {
            expected=count;
            read=0;
            covered=partial||['observed','evaluated'].includes(data.status)&&!data.gaps?.length;
          }
          guidance=data.status==='inconclusive'?blocked(data,saved):
            partial&&count===0?{action:'stop',reason:'no_verified_matches',hint:'No verified matches. Total unknown.'}:
            count===0?{action:'stop',reason:'no_matches',hint:'No matches. Stop paging.'}:
            !paged?{action:'stop',reason:'summary_only'}:{action:'first',hint:begin};
        }
        if(completion) guidance=completionGuide(guidance,covered,partial);
        return {...reply,_meta:{...reply._meta,'hugr/pagination':structuredClone(guidance)}};
      } finally {busy=false;}
    }});
  }
  return {tools,close};
}
