// Host-only transport. Only adapter-generated fixed operations are accepted.
// The token is never included in config, observations or error messages.
const endpoints={
 github:"https://api.github.com",gitlab:"https://gitlab.com",circleci:"https://circleci.com",
 linear:"https://api.linear.app",jira:"https://api.atlassian.com",slack:"https://slack.com",
 teams:"https://graph.microsoft.com",google:"https://run.googleapis.com",azure:"https://management.azure.com",
 digitalocean:"https://api.digitalocean.com",railway:"https://backboard.railway.com",
 render:"https://api.render.com",fly:"https://api.machines.dev",
};
const paths={
 github:/^\/repos\/[^/]+\/[^/]+\/(?:actions\/runs\/\d+\/attempts\/\d+|deployments\/\d+(?:\/statuses)?)$/,
 gitlab:/^\/api\/v4\/projects\/\d+\/pipelines\/\d+$/,
 circleci:/^\/api\/v2\/(?:pipeline|workflow)\/[^/]+$/,
 jira:/^\/ex\/jira\/[^/]+\/rest\/api\/3\/issue\/[^/]+$/,
 slack:/^\/api\/conversations\.info$/,
 teams:/^\/v1\.0\/teams\/[^/]+\/channels\/[^/]+$/,
 kubernetes:/^\/apis\/apps\/v1\/namespaces\/[^/]+\/deployments\/[^/]+$/,
 google:/^\/v2\/projects\/[^/]+\/locations\/[^/]+\/services\/[^/]+$/,
 azure:/^\/subscriptions\/[^/]+\/resourceGroups\/[^/]+\/providers\/Microsoft\.App\/containerApps\/[^/]+(?:\/revisions\/[^/]+)?$/,
 digitalocean:/^\/v2\/apps\/[^/]+(?:\/deployments\/[^/]+)?$/,
 render:/^\/v1\/services\/[^/]+(?:\/deploys\/[^/]+)?$/,
 fly:/^\/v1\/apps\/[^/]+\/machines\/[^/]+$/,
};
const queries={
 linearIssue:["linear","/graphql","query Issue($id:String!){issue(id:$id){id team{id} state{type} updatedAt}}",["id"]],
 railwayService:["railway","/graphql/v2","query Service($id:String!){service(id:$id){id projectId}}",["id"]],
 railwayInstance:["railway","/graphql/v2","query Instance($serviceId:String!,$environmentId:String!){serviceInstance(serviceId:$serviceId,environmentId:$environmentId){id numReplicas latestDeployment{id status createdAt}}}",["serviceId","environmentId"]],
};
const fail=code=>{throw Error(code)};
export function createIO(provider,{token,kubernetesOrigin,signal,publicGitHub=false}={}, {fetchImpl=fetch,now=Math.floor(Date.now()/1000),requestTimeout=10000,totalTimeout=45000}={}){
 if(typeof publicGitHub!=="boolean" || (publicGitHub && (provider!=="github"||token!==undefined)))fail("invalid_config");
 if(!publicGitHub && (typeof token!=="string"||!/^[!-~]{1,4096}$/.test(token)))fail("not_configured");
 const base=provider==="kubernetes"?kubernetesOrigin:endpoints[provider];
 let origin;try{origin=new URL(base)}catch{fail("invalid_config")}
 if(origin.protocol!=="https:"||origin.username||origin.password||origin.pathname!=="/"||origin.search||origin.hash)fail("invalid_config");
 const headers={accept:"application/json"};
 if(!publicGitHub)headers.authorization="Bearer "+token;
 if(provider==="github"){headers.accept="application/vnd.github+json";headers["X-GitHub-Api-Version"]="2022-11-28"}
 if(provider==="gitlab"){delete headers.authorization;headers["PRIVATE-TOKEN"]=token}
 if(provider==="circleci"){delete headers.authorization;headers["Circle-Token"]=token}
 let calls=0,busy=false;
 const deadline=AbortSignal.any([AbortSignal.timeout(totalTimeout),...(signal?[signal]:[])]);
 async function request(path,query,payload){
   if(busy)fail("concurrent_read");if(++calls>32)fail("read_limit");
   if(typeof path!=="string"||!path.startsWith("/")||/[%](?:2e|2f|5c|25|00)|[\\?#\s]/i.test(path)||path.includes("//"))fail("invalid_request");
   const url=new URL(path,origin);if(url.origin!==origin.origin||url.pathname!==path)fail("invalid_request");
   for(const [k,v] of Object.entries(query)){if(typeof v!=="string"||v.length>256)fail("invalid_request");url.searchParams.set(k,v)}
   const s=AbortSignal.any([deadline,AbortSignal.timeout(requestTimeout)]);
   busy=true;
   try{
     s.throwIfAborted();
     const r=await fetchImpl(url,{method:payload?"POST":"GET",headers:payload?{...headers,"content-type":"application/json"}:headers,body:payload?JSON.stringify(payload):undefined,redirect:"error",credentials:"omit",signal:s});
     if(!r.ok){await r.body?.cancel();fail(r.status===401||r.status===403?"access_denied":r.status===429?"rate_limited":r.status===404?"not_found":"upstream_failed")}
     const limit=512*1024;
     if(Number(r.headers.get("content-length"))>limit){await r.body?.cancel();fail("response_too_large")}
     if(!r.body)fail("invalid_response");
     let bytes=0;const parts=[];
     for await(const chunk of r.body){bytes+=chunk.length;if(bytes>limit)fail("response_too_large");parts.push(chunk)}
     s.throwIfAborted();
     let body;try{body=JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(Buffer.concat(parts)))}catch{fail("invalid_response")}
     return {body,headers:r.headers};
   }catch(e){
     if(s.aborted)fail("timeout");
     if(["access_denied","rate_limited","not_found","upstream_failed","response_too_large","invalid_response"].includes(e.message))throw Error(e.message);
     fail("upstream_failed");
   }finally{busy=false}
 }
 return {
   now,
   // An explicit Studio action. Keep the general get() operation set unchanged.
   listDeployments(repository,environment){
     if(provider!=="github"||typeof repository!=="string"||!/^[a-zA-Z0-9-]{1,39}\/[a-zA-Z0-9_][a-zA-Z0-9_.-]{0,99}$/.test(repository)
       ||typeof environment!=="string"||!/^[a-zA-Z0-9][a-zA-Z0-9_./:-]{0,95}$/.test(environment))fail("invalid_request");
     return request("/repos/"+repository+"/deployments",{environment,per_page:"20"});
   },
   get(path,query={}){
     if(!paths[provider]?.test(path))fail("invalid_request");
     const allowed=provider==="github"&&path.endsWith("/statuses")?["page","per_page"]:provider==="jira"?["fields"]:provider==="slack"?["channel"]:provider==="teams"?["$select"]:provider==="azure"?["api-version"]:[];
     if(Object.keys(query).some(k=>!allowed.includes(k)))fail("invalid_request");
     if(provider==="jira"&&query.fields!=="status,project,updated"||provider==="teams"&&query["$select"]!=="id,isArchived"||provider==="azure"&&query["api-version"]!=="2025-07-01")fail("invalid_request");
     return request(path,query);
   },
   async graph(operation,variables){
     const op=queries[operation];if(!op||op[0]!==provider)fail("invalid_request");
     if(Object.keys(variables).length!==op[3].length||op[3].some(k=>typeof variables[k]!=="string"||!/^[A-Za-z0-9_-]{1,128}$/.test(variables[k])))fail("invalid_request");
     const {body}=await request(op[1],{},{query:op[2],variables});
     if(body?.errors?.length)fail(body.errors.some(e=>["RATELIMITED","RATE_LIMITED"].includes(e.extensions?.code))?"rate_limited":"invalid_response");
     return body;
   }
 };
}
