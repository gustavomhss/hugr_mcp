(stores,policy,get)=>{
 const review=[],unknown=[];let total=0;
 const iso=s=>new Date(s*1000).toISOString();
 const scope=s=>typeof s.scope==='string'?s.scope:'';
 function run(i,s){
  try{
   if(!s||!s.scope||s.environment!=='production'||s.live!==false||!Array.isArray(s.before)||!Array.isArray(s.after)||s.before.length!==2||s.after.length!==2||s.before[1]!==s.after[0]||!Number.isInteger(s.before[0])||!Number.isInteger(s.before[1])||!Number.isInteger(s.after[1])||!(s.before[0]<s.before[1]&&s.after[0]<s.after[1])) throw 0;
   const [a,b]=s.before,[c,d]=s.after,src=s.sources;if(!src||!src.deploy||!src.latency||!src.failures||!src.revenue)throw 0;
   const req=(path,q)=>{let r=get(i,path,q);if(!r||!r.body)throw 0;return r};
   let success=0;
   if(src.deploy.provider==='github'){
    for(const id of src.deploy.api.deploymentIds){let x=req(`/repos/owner/repo/deployments/${id}`,{}).body;if(x.id!==id||x.environment!=='production'||typeof x.sha!=='string')throw 0;let page=1,all=[],link='';do{let r=req(`/repos/owner/repo/deployments/${id}/statuses`,{per_page:100,page});all.push(...r.body);link=r.link||'';page++;if(page>4&&link.includes('rel="next"'))throw 0}while(link.includes('rel="next"'));for(const z of all){if(z.environment!=='production'||!z.created_at)throw 0;if(z.state==='success'&&Date.parse(z.created_at)>=c*1000&&Date.parse(z.created_at)<d*1000)success++}}
   }else if(src.deploy.provider==='vercel'){
    for(const id of src.deploy.api.deploymentIds){let z=req('/v13/deployments/'+id,{teamId:'team_test',withGitRepoInfo:true}).body;if(z.id!==id||z.ownerId!=='team_test'||z.projectId!=='prj_test'||z.target!=='production'||!/^([0-9a-f]{40})$/.test(z.gitSource.sha))throw 0;if(z.readyState==='READY'&&z.ready>=c*1000&&z.ready<d*1000)success++}
   }else throw 0;
   const lat=[];
   // further implementation
   throw 0;
  }catch(e){unknown.push(scope(s))}
 }
 stores.forEach((s,i)=>run(i,s));unknown.sort();return {review:review.sort(),unknown:[...new Set(unknown)],total,decision:total>=policy.threshold?'hold':unknown.length?'investigate':'clear'}
}
