// Isolated OPS-11 candidate. No provider access, runtime registration or effects.
function compare(a,b){return a<b?-1:a>b?1:0;}

function record(x){return x!==null&&typeof x==="object"&&!Array.isArray(x);}

function alias(x){return typeof x==="string"&&/^[A-Za-z][A-Za-z0-9_-]{0,23}$/.test(x);}

function epoch(x){return Number.isSafeInteger(x)&&x>=0&&x<=253402300799;}

function integer(x,min,max){return Number.isSafeInteger(x)&&x>=min&&x<=max;}

function distinct(x){return new Set(x).size===x.length;}

function names(x,min,max){return Array.isArray(x)&&x.length>=min&&x.length<=max&&x.every(alias)&&distinct(x);}

function bounded(x,min,max){return Array.isArray(x)&&x.length>=min&&x.length<=max;}

function period(x){return record(x)&&epoch(x.start)&&epoch(x.end)&&x.start<x.end;}

function signature(x){return record(x)&&alias(x.operation)&&x.operation===x.operation.toLowerCase()&&typeof x.code==="string"&&/^[A-Za-z0-9_-]{1,16}$/.test(x.code);}

function samePeriod(a,b){return a.start===b.start&&a.end===b.end;}

function sameSignature(a,b){return a.operation===b.operation&&a.code===b.code;}

function validCore(x){
 if(!record(x)||!record(x.scope)||!period(x.scope)||!alias(x.scope.tenant)||!alias(x.scope.environment)||!alias(x.scope.service)||!alias(x.scope.policyId)||!epoch(x.asOf)||x.asOf<x.scope.end||!names(x.scope.authorizedAccounts,1,8)||!names(x.scope.authorizedTechnicalServices,1,12)||!record(x.policy)||!integer(x.policy.maxGraphAgeSeconds,1,3600)||!integer(x.policy.minAfter,1,40)||!period(x.window)||x.window.start<x.scope.start||x.window.end>x.scope.end||x.window.end>x.asOf||x.window.end-x.window.start>43200||!signature(x.signature)||!names(x.origins,1,4)||x.origins.some(n=>!x.scope.authorizedTechnicalServices.includes(n))||!record(x.sourceStatus))return false;
 return true;
}

function validGraph(g){
 return record(g)&&alias(g.account)&&names(g.nodes,1,12)&&bounded(g.edges,0,144)&&g.edges.every(e=>record(e)&&typeof e.id==="string"&&/^[A-Za-z0-9_-]{1,40}$/.test(e.id)&&alias(e.from)&&alias(e.to)&&typeof e.bilateral==="boolean"&&g.nodes.includes(e.from)&&g.nodes.includes(e.to))&&distinct(g.edges.map(e=>e.id))&&distinct(g.edges.map(e=>e.from+"/"+e.to))&&typeof g.complete==="boolean"&&integer(g.outsideSelection,0,3072)&&epoch(g.observedAt)&&epoch(g.collectionStartedAt)&&epoch(g.collectionFinishedAt)&&g.collectionStartedAt<=g.observedAt&&g.observedAt<=g.collectionFinishedAt;
}

function validBinding(b){
 return record(b)&&alias(b.service)&&alias(b.account)&&alias(b.logGroupAlias)&&["explicit","aliases"].includes(b.mode)&&names(b.operations,1,40)&&b.operations.every(n=>n===n.toLowerCase())&&bounded(b.codes,1,40)&&b.codes.every(c=>typeof c==="string"&&/^[A-Za-z0-9_-]{1,16}$/.test(c))&&distinct(b.codes)&&b.normalization==="operation_code_v1"&&typeof b.emissionAttested==="boolean";
}

function validCheck(c){
 return record(c)&&alias(c.service)&&alias(c.account)&&typeof c.id==="string"&&/^[A-Za-z0-9_-]{1,40}$/.test(c.id)&&["match","no_match","unknown"].includes(c.state)&&typeof c.complete==="boolean"&&period(c.window)&&signature(c.signature)&&integer(c.before,0,40)&&(c.after===null||(integer(c.after,0,40)&&c.before+c.after<=40))&&typeof c.emissionAttested==="boolean"&&c.normalization==="operation_code_v1"&&["explicit","aliases"].includes(c.identityMode);
}

function verdict(state,reason,action,metrics={},witnesses=[],gaps=[]){
 return {version:1,candidate:"OPS-11",state,reason,action,metrics,witnesses,gaps,causality:"not_established",limitations:["Paths describe the selected observed topology, not propagation, health, or cause.","A log check covers only the exact signature and observed window.","No next check or remediation is executed."]};
}

function analyzeFrontier(x){
 const fail=(r,a,m={},g=[])=>verdict("inconclusive",r,a,m,[],g);
 const supported=(r,a,m,w=[])=>verdict("supported",r,a,m,w);
 if(!record(x)||!record(x.scope))return verdict("invalid","missing_scope",null);
 if(!validCore(x))return verdict("invalid","invalid_config",null);
 const failures=["access_denied","rate_limited","timeout","unavailable","pagination_incomplete","scope_mismatch","invalid_observation","invalid_response","upstream_failed","read_limit","response_too_large","not_configured","not_found","evidence_stale","invalid_config","partial"];
 for(const source of ["topology","originChecks"]){
   const s=x.sourceStatus[source];
   if(s!=="complete")return fail("required_source_"+(failures.includes(s)?s:"unavailable"),"verify_required_source",{},[source]);
 }
 if(!validGraph(x.graph)||!bounded(x.checks,0,12)||!x.checks.every(validCheck)||!distinct(x.checks.map(c=>c.service))||!distinct(x.checks.map(c=>c.id))||!bounded(x.logBindings,0,12)||!x.logBindings.every(validBinding)||!distinct(x.logBindings.map(b=>b.service)))return verdict("invalid","invalid_evidence",null);
 const g=x.graph, allowed=new Set(x.scope.authorizedTechnicalServices), accounts=new Set(x.scope.authorizedAccounts);
 if(!accounts.has(g.account)||g.nodes.some(n=>!allowed.has(n))||x.origins.some(n=>!g.nodes.includes(n))||x.checks.some(c=>!allowed.has(c.service)||!g.nodes.includes(c.service)||!accounts.has(c.account))||x.logBindings.some(b=>!allowed.has(b.service)||!accounts.has(b.account)))return fail("required_source_scope_mismatch","verify_required_source");
 if(g.collectionFinishedAt>x.asOf||g.observedAt>x.asOf||x.asOf-g.collectionStartedAt>x.policy.maxGraphAgeSeconds)return fail("graph_stale","verify_topology");
 if(!g.complete||g.outsideSelection>0||g.edges.some(e=>!e.bilateral)||g.nodes.length!==allowed.size)return fail("graph_coverage_incomplete","verify_topology");
 const check=new Map(x.checks.map(c=>[c.service,c])),bindings=new Map(x.logBindings.map(b=>[b.service,b]));
 const bound=n=>{const b=bindings.get(n);return b&&b.mode==="explicit"&&b.emissionAttested&&b.operations.includes(x.signature.operation)&&b.codes.includes(x.signature.code);};
 const valid=c=>c&&bound(c.service)&&bindings.get(c.service).account===c.account&&c.complete&&c.emissionAttested&&c.identityMode==="explicit"&&sameSignature(c.signature,x.signature)&&samePeriod(c.window,x.window)&&c.after!==null&&c.state===(c.after>=x.policy.minAfter?"match":"no_match");
 for(const n of [...x.origins].sort(compare)){
   const c=check.get(n);
   if(c&&!samePeriod(c.window,x.window))return fail("origin_window_mismatch","verify_origin",{},[n]);
   if(c&&(c.identityMode!=="explicit"||!sameSignature(c.signature,x.signature)||!bound(n)))return fail("signature_identity_unverified","verify_origin",{},[n]);
   if(!valid(c))return fail("origin_unverified","verify_origin",{},[n]);
 }
 const origins=x.origins.filter(n=>check.get(n).after>=x.policy.minAfter).sort(compare);
 if(!origins.length)return supported("no_observed_origin_symptom","review_symptom_definition",{next:null,rank:[],observedOrigins:0});
 const adjacency=new Map(g.nodes.map(n=>[n,g.edges.filter(e=>e.from===n).sort((a,b)=>compare(a.to,b.to))]));
 const candidates=new Map();
 for(const origin of origins){
   const visited=new Set([origin]),queue=[{node:origin,path:[origin],edgeIds:[]}];
   for(let i=0;i<queue.length;i++){
     const p=queue[i];
     for(const e of adjacency.get(p.node)){
       if(visited.has(e.to))continue;
       visited.add(e.to);
       const next={node:e.to,path:[...p.path,e.to],edgeIds:[...p.edgeIds,e.id]};
       if(valid(check.get(e.to))){queue.push(next);continue;}
       const w={origin,path:next.path,edgeIds:next.edgeIds,checkId:check.get(origin).id,verifiedCheckIds:p.path.map(n=>check.get(n).id)};
       const rows=candidates.get(e.to)??[];rows.push(w);candidates.set(e.to,rows);
     }
   }
 }
 const sorted=[...candidates].sort((a,b)=>b[1].length-a[1].length||compare(a[0],b[0]));
 if(!sorted.length)return supported("no_unchecked_frontier","review_other_hypotheses",{next:null,rank:[]});
 const [next,witnesses]=sorted[0];
 if(!bound(next))return fail("frontier_binding_missing","verify_log_binding",{topologicalCandidate:next},[next]);
 // The complete ranking is at most 12 aliases. Only leading-candidate paths are emitted.
 return supported(witnesses.length>1?"shared_unchecked_dependency":"remaining_unchecked_dependency","inspect_next",{next,distinctOrigins:witnesses.length,rank:sorted.map(([n])=>n),candidateCounts:sorted.map(([service,ws])=>({service,distinctOrigins:ws.length})),observedOrigins:origins.length},witnesses);
}

export { analyzeFrontier, validCore, validBinding };
