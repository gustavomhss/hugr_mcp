// Only test/demo fixture responses; no network fallback.
import { cases, costOptions, mockIO } from "./fixtures.mjs";
export function fixtureFetch(c){
 const io=mockIO(c),seen=[];
 const fetchImpl=async(url,init)=>{
  if(init.redirect!=="error"||init.credentials!=="omit")throw Error("invalid_fixture_transport");
  const path=url.pathname;
  if(init.method==="GET"){
   const q=Object.fromEntries(url.searchParams),key=Object.hasOwn(c.reads,path+"?page="+q.page)?path+"?page="+q.page:path;
   if(!Object.hasOwn(c.reads,key))throw Error("unexpected_mock_request");
   seen.push(key);const {body,headers}=await io.get(path,q);
   const link=headers.get("link");
   return new Response(JSON.stringify(body),{headers:{"content-type":"application/json",...(link?{link}:{})}});
  }
  if(init.method!=="POST"||!["/graphql","/graphql/v2"].includes(path))throw Error("unexpected_mock_request");
  const data=JSON.parse(init.body);
  const key=data.query.startsWith("query Issue(")?"linearIssue":data.query.startsWith("query Service(")?"railwayService":data.query.startsWith("query Instance(")?"railwayInstance":null;
  if(!key||!Object.hasOwn(c.graphs??{},key))throw Error("unexpected_mock_request");
  seen.push(key);return new Response(JSON.stringify(await io.graph(key,data.variables)),{headers:{"content-type":"application/json"}});
 };
 return {fetchImpl,seen};
}
export function demoInputs(){
 const chosen=Object.fromEntries([...new Set(cases.map(c=>c.provider))].map(p=>[p,cases.find(c=>c.provider===p&&!c.error)]));
 const sources=Object.entries(chosen).map(([p,c])=>({id:"02-delivery/"+p,options:c.options,...(p==="kubernetes"?{kubernetesOrigin:"https://fixture.invalid"}:{})}));
 for(const p of ["aws","azure"])sources.push({id:"02-delivery/"+p+"_focus",options:costOptions(p,0,"12.34")});
 const env=Object.fromEntries(Object.keys(chosen).map(p=>["HUGR_DELIVERY_"+p.toUpperCase()+"_TOKEN","synthetic-only"]));
 const origins={"api.github.com":"github","gitlab.com":"gitlab","circleci.com":"circleci","api.linear.app":"linear","api.atlassian.com":"jira","slack.com":"slack","graph.microsoft.com":"teams","fixture.invalid":"kubernetes","run.googleapis.com":"google","management.azure.com":"azure","api.digitalocean.com":"digitalocean","backboard.railway.com":"railway","api.render.com":"render","api.machines.dev":"fly"};
 const fetches=Object.fromEntries(Object.entries(chosen).map(([p,c])=>[p,fixtureFetch(c).fetchImpl]));
 return {selection:{version:1,sources},env,now:200,synthetic:true,fetchImpl:(url,init)=>{
   const p=origins[url.hostname];if(!p)throw Error("unexpected_mock_origin");
   return fetches[p](url,init);
 }};
}
