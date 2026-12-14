const fixtures = (function makeFixtures(){
 const a="a".repeat(40),b="b".repeat(40),image="sha256:"+"c".repeat(64),t=n=>new Date(n*1000).toISOString(),u=n=>"00000000-0000-4000-8000-"+String(n).padStart(12,"0"),scope="checkout:prod",ci={scope,expectedRevision:a,start:100,end:200};
 const cases=[];
 const add=(provider,name,options,reads,expected,extra={})=>cases.push({provider,name,options,reads,expected,...extra});
 const h={...ci,owner:"demo",repo:"app",workflow:7,attempts:[{run:1,attempt:1},{run:1,attempt:2}],deployment:10,environment:"prod"},hp="/repos/demo/app",p1=hp+"/actions/runs/1/attempts/1",p2=hp+"/actions/runs/1/attempts/2",dp=hp+"/deployments/10",sp=dp+"/statuses";
 const hr=(attempt,conclusion,rev=a)=>({id:1,run_attempt:attempt,workflow_id:7,repository:{full_name:"demo/app"},head_sha:rev,status:"completed",conclusion,updated_at:t(100+attempt*10)});
 const gh={[p1]:hr(1,"failure"),[p2]:hr(2,"success"),[dp]:{id:10,environment:"prod",sha:a},[sp]:[{id:11,state:"success",created_at:t(130)}]};
 add("github","same revision recovery",h,gh,"same_revision_recovered");
 add("github","later other revision",{...h,attempts:[{run:1,attempt:1},{run:2,attempt:1}]},{...gh,[hp+"/actions/runs/2/attempts/1"]:{...hr(1,"success",b),id:2,updated_at:t(150)},[dp]:{...gh[dp],sha:b}},"later_other_revision_not_recovery");
 add("github","same run changed revision rejected",h,{...gh,[p2]:hr(2,"success",b)},null,{error:"conflicting_evidence"});
 add("github","failed revision deployment reported",h,{...gh,[p2]:hr(2,"failure")},"failed_revision_deployment_reported");
 add("github","green but deployment differs",h,{...gh,[dp]:{...gh[dp],sha:b}},"ci_green_deployment_other_revision");
 add("github","pagination",h,{...gh,[sp+"?page=1"]:[{id:11,state:"pending",created_at:t(125)}],[sp+"?page=2"]:[{id:12,state:"success",created_at:t(130)}]},"same_revision_recovered",{links:{[sp+"?page=1"]:'<https://api.github.com/ignored>; rel="next"'}});
 add("github","truncation",h,gh,"deployment_unconfirmed",{links:{[sp]:'<https://api.github.com/ignored>; rel="next"'}});
 add("github","duplicate status",h,{...gh,[sp]:[gh[sp][0],gh[sp][0]]},null,{error:"conflicting_evidence"});
 add("github","time conflict",h,{...gh,[p2]:{...hr(2,"success"),updated_at:t(110)}},"conflicting_evidence");
 add("github","wrong scope",h,{...gh,[dp]:{...gh[dp],environment:"staging"}},null,{error:"scope_mismatch"});
 add("github","missing statuses",h,{...gh,[sp]:[]},"ci_green_deployment_unconfirmed");
 const gl={...ci,project:9,ref:"main",pipelineSource:"push",pipelines:[1,2]},gp="/api/v4/projects/9/pipelines/",gr=(id,status,rev=a)=>({id,project_id:9,ref:"main",source:"push",sha:rev,status,finished_at:t(110+id*10)});
 add("gitlab","recovery",gl,{[gp+1]:gr(1,"failed"),[gp+2]:gr(2,"success")},"same_revision_recovered");
 add("gitlab","other revision",gl,{[gp+1]:gr(1,"failed"),[gp+2]:gr(2,"success",b)},"later_other_revision_not_recovery");
 add("gitlab","missing terminal timestamp",gl,{[gp+1]:gr(1,"failed"),[gp+2]:{...gr(2,"success"),finished_at:null}},"expected_revision_pending");
 add("gitlab","short SHA",gl,{[gp+1]:gr(1,"failed"),[gp+2]:gr(2,"success","aaaaaaa")},null,{error:"invalid_response"});
 const cc={...ci,projectSlug:"gh/demo/app",workflowName:"build",workflows:[{pipeline:u(1),workflow:u(2)},{pipeline:u(3),workflow:u(4)}]},cp=(id,revision)=>({id,project_slug:cc.projectSlug,vcs:{revision}}),cw=(id,pipeline_id,status,at)=>({id,pipeline_id,project_slug:cc.projectSlug,name:"build",status,stopped_at:t(at)}),c1="/api/v2/pipeline/"+u(1),c2="/api/v2/pipeline/"+u(3),w1="/api/v2/workflow/"+u(2),w2="/api/v2/workflow/"+u(4),cr={[c1]:cp(u(1),a),[c2]:cp(u(3),a),[w1]:cw(u(2),u(1),"failed",110),[w2]:cw(u(4),u(3),"success",120)};
 add("circleci","recovery",cc,cr,"same_revision_recovered");
 add("circleci","other revision",cc,{...cr,[c2]:cp(u(3),b)},"later_other_revision_not_recovery");
 add("circleci","wrong pipeline linkage",cc,{...cr,[w2]:cw(u(4),u(1),"success",120)},null,{error:"scope_mismatch"});
 const l={scope,expectedRevision:a,team:u(6),issues:[{id:u(5),revision:a}]},lin=s=>({data:{issue:{id:u(5),team:{id:u(6)},state:{type:s},updatedAt:t(120)}}});
 add("linear","linked open",l,{},"linked_commitment_open",{graphs:{linearIssue:lin("started")}});
 add("linear","linked complete",l,{},"linked_commitments_complete",{graphs:{linearIssue:lin("completed")}});
 add("linear","unrelated issue",{...l,issues:[{id:u(5),revision:b}]},{},"no_linked_commitments",{graphs:{linearIssue:lin("completed")}});
 add("linear","GraphQL errors",l,{},null,{graphs:{linearIssue:{...lin("completed"),errors:[{}]}},error:"invalid_response"});
 const j={scope,cloud:u(7),project:"10001",expectedRevision:a,issues:[{id:"10002",revision:a}]},jp="/ex/jira/"+u(7)+"/rest/api/3/issue/10002",jr=s=>({id:"10002",fields:{project:{id:"10001"},status:{statusCategory:{key:s}},updated:t(120)}});
 add("jira","open",j,{[jp]:jr("indeterminate")},"linked_commitment_open");add("jira","done",j,{[jp]:jr("done")},"linked_commitments_complete");
 const comm={scope,change:"release-a",start:100,end:200,deadline:150},sl={...comm,team:"T123",channel:"C123",receipt:{id:"receipt-1",channel:"C123",change:"release-a",at:140}},sr={ok:true,channel:{id:"C123",context_team_id:"T123",is_im:false,is_mpim:false,is_archived:false}},slp="/api/conversations.info";
 add("slack","receipt on time",sl,{[slp]:sr},"receipt_on_time");add("slack","absent receipt",{...sl,receipt:null},{[slp]:sr},"receipt_missing");add("slack","auth denied",sl,{[slp]:{ok:false,error:"missing_scope"}},null,{error:"access_denied"});
 const tc="19:abcd@thread.tacv2",te={...comm,team:u(8),channel:tc,receipt:{id:"receipt-2",channel:tc,change:"release-a",at:160}},tp="/v1.0/teams/"+u(8)+"/channels/"+encodeURIComponent(tc);
 add("teams","receipt late",te,{[tp]:{id:tc,isArchived:false}},"receipt_late");add("teams","archived no receipt",{...te,receipt:null},{[tp]:{id:tc,isArchived:true}},"channel_archived_receipt_missing");add("teams","wrong receipt",{...te,receipt:{...te.receipt,channel:"wrong"}},{[tp]:{id:tc,isArchived:false}},null,{error:"scope_mismatch"});
 const k={scope,namespace:"prod",deployment:"checkout",uid:u(9),generation:3},kp="/apis/apps/v1/namespaces/prod/deployments/checkout",kr={metadata:{namespace:"prod",name:"checkout",uid:u(9),generation:3},spec:{replicas:3},status:{observedGeneration:3,availableReplicas:3,updatedReplicas:3,replicas:3}};
 add("kubernetes","rollout",k,{[kp]:kr},"rollout_capacity_met");add("kubernetes","old pods",k,{[kp]:{...kr,status:{...kr.status,updatedReplicas:1}}},"old_or_extra_replicas_present");add("kubernetes","stale generation",k,{[kp]:{...kr,status:{...kr.status,observedGeneration:2}}},"rollout_unverified");add("kubernetes","known zero",k,{[kp]:{...kr,spec:{replicas:0},status:{observedGeneration:3,availableReplicas:0,updatedReplicas:0,replicas:0}}},"scaled_to_zero");add("kubernetes","missing count",k,{[kp]:{...kr,status:{observedGeneration:3}}},"rollout_unverified");
 const g={scope,project:"demo-project",location:"us-central1",service:"checkout",expectedRevision:"checkout-003"},gn="projects/demo-project/locations/us-central1/services/checkout",gpath="/v2/"+gn,grun={name:gn,generation:"3",observedGeneration:"3",reconciling:false,latestCreatedRevision:"checkout-003",latestReadyRevision:"checkout-003",trafficStatuses:[{revision:"checkout-003",percent:100}]};
 add("google","full traffic",g,{[gpath]:grun},"expected_revision_full_reported_traffic");add("google","ready zero traffic",g,{[gpath]:{...grun,trafficStatuses:[{revision:"checkout-002",percent:100}]}},"expected_revision_ready_no_traffic");add("google","reconciling",g,{[gpath]:{...grun,reconciling:true}},"rollout_unverified");
 const az={scope,subscription:u(10),group:"demo-rg",app:"checkout",expectedRevision:"checkout--003"},azp="/subscriptions/"+u(10)+"/resourceGroups/demo-rg/providers/Microsoft.App/containerApps/checkout",azr={id:azp,properties:{latestRevisionName:"checkout--003",latestReadyRevisionName:"checkout--003",runningStatus:"Running",provisioningState:"Succeeded"}};
 add("azure","ready not traffic proof",az,{[azp]:azr},"expected_revision_reported_ready");add("azure","old revision ready",az,{[azp]:{...azr,properties:{...azr.properties,latestReadyRevisionName:"checkout--002"}}},"expected_revision_not_ready");
 const d={scope,app:u(11),expectedDeployment:u(12)},dap="/v2/apps/"+u(11),dd=dap+"/deployments/"+u(12);
 add("digitalocean","active",d,{[dap]:{app:{id:u(11),active_deployment:{id:u(12)}}},[dd]:{deployment:{id:u(12),phase:"ACTIVE"}}},"expected_deployment_reported_active");add("digitalocean","old active expected failed",d,{[dap]:{app:{id:u(11),active_deployment:{id:u(18)}}},[dd]:{deployment:{id:u(12),phase:"ERROR"}}},"old_deployment_active_expected_failed");
 const r={scope,project:u(13),service:u(14),environment:u(15),instance:u(16),expectedDeployment:u(17)},rs={data:{service:{id:u(14),projectId:u(13)}}},ri=s=>({data:{serviceInstance:{id:u(16),numReplicas:3,latestDeployment:{id:u(17),status:s,createdAt:t(120)}}}});
 add("railway","success not capacity",r,{},"expected_deployment_reported_success",{graphs:{railwayService:rs,railwayInstance:ri("SUCCESS")}});add("railway","crashed",r,{},"expected_deployment_failed",{graphs:{railwayService:rs,railwayInstance:ri("CRASHED")}});
 const re={scope,service:"srv-demo",expectedDeployment:"dep-new",expectedRevision:a,deployments:["dep-new","dep-old"]},rp="/v1/services/srv-demo",rn=rp+"/deploys/dep-new",ro=rp+"/deploys/dep-old",rr={[rp]:{id:"srv-demo"},[rn]:{id:"dep-new",commit:{id:a},status:"live"},[ro]:{id:"dep-old",commit:{id:b},status:"deactivated"}};
 add("render","expected live",re,rr,"expected_deployment_reported_live");add("render","old live expected failed",re,{...rr,[rn]:{...rr[rn],status:"build_failed"},[ro]:{...rr[ro],status:"live"}},"old_revision_live_expected_failed");
 const f={scope,app:"demo",machines:["m1","m2"],image,minimum:2},fp="/v1/apps/demo/machines/",fr=id=>({id,state:"started",image_ref:{digest:image},checks:[{status:"passing"}]});
 add("fly","capacity met",f,{[fp+"m1"]:fr("m1"),[fp+"m2"]:fr("m2")},"selected_capacity_met");add("fly","wrong image",f,{[fp+"m1"]:fr("m1"),[fp+"m2"]:{...fr("m2"),image_ref:{digest:"sha256:"+"d".repeat(64)}}},"selected_capacity_below_minimum");add("fly","unknown checks",f,{[fp+"m1"]:fr("m1"),[fp+"m2"]:{...fr("m2"),checks:null}},"selected_capacity_unverified");
 function mockIO(fixture){
  const calls=[];
  return {calls,now:200,async get(path,query={}){
   const key=Object.hasOwn(fixture.reads,path+"?page="+query.page)?path+"?page="+query.page:path;
   calls.push({path,query});if(!Object.hasOwn(fixture.reads,key))throw Error("unexpected_mock_request");
   return {body:JSON.parse(JSON.stringify(fixture.reads[key])),headers:{get:name=>name==="link"?fixture.links?.[key]??null:null}};
  },async graph(op,variables){calls.push({op,variables});if(!Object.hasOwn(fixture.graphs??{},op))throw Error("unexpected_mock_request");return JSON.parse(JSON.stringify(fixture.graphs[op]))}};
 }
 function costOptions(provider,start,value,extra={}){
  const account=provider+"-account",resource=provider+"-resource",currency="USD";
  return {provider,focusVersion:"1.0",basis:"BilledCost",scope:"checkout:prod:logical-compute-slot",account,resource,currency,window:[start,start+60],coverage:"complete",confirmedZero:false,exportId:provider+"-export-"+start,records:[{recordId:provider+"-row-"+start,BillingAccountId:account,ResourceId:resource,BillingCurrency:currency,ChargePeriodStart:start,ChargePeriodEnd:start+60,ChargeCategory:"Usage",ChargeClass:null,BilledCost:value}],...extra};
 }
 return {cases,mockIO,costOptions};
})();
export const { cases, mockIO, costOptions } = fixtures;
