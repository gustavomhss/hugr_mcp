// Advice for context that is accidentally changing which rows qualify.
// Do not generalize to arbitrary scalar comparisons or suppress prerequisites.
export function contextIssues({intent},{question='',filters,keys={}}){
  const text=question.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase();
  const issues=[];
  const filterContext=/\b(?:filtros? (?:de )?contexto|context(?:ual)? filters?|scalar filters?)\b/.test(text);
  const empty=/\b(?:zero (?:linhas|rows|matches)|no rows|empty (?:report|result)|relatorio vazio)\b/.test(text);
  if(filters===undefined&&filterContext&&empty){
    for(const {as,on,require=[]} of intent.from){
      if(on)continue;
      for(const [index,{field,op,value}] of require.entries()){
        if(!['gt','lt'].includes(op)||typeof value!=='number')continue;
        issues.push({code:'context_filter_as_guard',as,kind:'require',index,field,
          hint:'A failed require withholds the report. Use where if this threshold should yield zero rows. Keep actual coverage prerequisites in require.'});
      }
    }
  }
  // A row identifier added beside unrelated whole-source metadata still
  // requires those metadata values to match. A shared project is fine.
  const mixed=intent.from.filter(s=>s.on?.some(p=>p.includes('[].')));
  const metadata=new Set(['scope','project','report','example','account','environment','region']);
  if(mixed.length>=2)for(let i=0;i<mixed[0].on.length;i++){
    const fields=mixed.map(s=>s.on[i]);
    if(!fields.every(p=>metadata.has(p))||new Set(fields).size===1)continue;
    for(const step of mixed){
      if(Object.hasOwn(keys,step.as)||Object.hasOwn(keys,step.source))continue;
      issues.push({code:'join_context_mismatch',as:step.as,field:step.on[i],position:i+1,
        hint:'Different global fields must match in addition to the row key. Remove this position unless the operator confirms a shared namespace.'});
    }
  }
  return issues;
}
