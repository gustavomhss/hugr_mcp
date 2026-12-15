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

export function pagedSession(session,saved) {
  const tools=new Map(session.tools);
  if(!tools.has(pageName)) return session;
  const dynamic=!!tools.get(pageName).descriptor.inputSchema.properties.reportId;
  const reference=dynamic?' Include the current summary’s reportId on every page.':'';
  const begin=first+reference;
  let guidance,reportId,cursor,busy=false,closed=false;
  const close=()=>{
    closed=true;
    session.close();
    guidance=reportId=cursor=undefined;
  };
  for(const name of [summaryName,pageName]) {
    const tool=tools.get(name);
    const page=name===pageName;
    const description=tool.descriptor.description+' '+(page?
      'Call smart_query_saved before reading pages. '+begin+' '+later:
      'Run this first. Use smart_query_page for matches. '+begin)+' '+terminal;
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
          guidance=cursor===null?{action:'stop',reason:'end_of_report',hint:'All pages were read. Stop paging.'}:
            {action:'next',hint:later+reference};
        } else if(!guidance||data.reportId!==reportId) {
          reportId=data.reportId;
          cursor=undefined;
          const count=Object.entries(data).find(([key])=>key.startsWith('matched'))?.[1];
          guidance=data.status==='inconclusive'?blocked(data,saved):
            count===0?{action:'stop',reason:'no_matches',hint:'No matches. Stop paging.'}:
            {action:'first',hint:begin};
        }
        return {...reply,_meta:{...reply._meta,'hugr/pagination':structuredClone(guidance)}};
      } finally {busy=false;}
    }});
  }
  return {tools,close};
}
