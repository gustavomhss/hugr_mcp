const core = (function deliveryCore(){
  // All paths are built from static operations and host-validated selections.
  const fail=(code="invalid_response")=>{throw new Error(code)};
  const check=(x,code)=>{if(!x)fail(code)};
  const sid=x=>{check(typeof x==="string"&&/^[A-Za-z0-9_.:@/-]{1,180}$/.test(x));return x};
  const sha=x=>{check(typeof x==="string"&&/^(?:[0-9a-f]{40}|[0-9a-f]{64})$/.test(x));return x};
  const integer=x=>{check(Number.isSafeInteger(x)&&x>=0);return x};
  const numid=x=>String(integer(x));
  const bool=x=>{check(typeof x==="boolean");return x};
  const time=x=>{check(typeof x==="string"&&/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?(?:Z|[+-]\d\d:?\d\d)$/.test(x));const n=Date.parse(x);check(Number.isFinite(n));return Math.floor(n/1000)};
  const identity=(a,b)=>check(a===b,"scope_mismatch");
  const arr=(x,max=100)=>{check(Array.isArray(x)&&x.length<=max,"invalid_response");return x};
  const unique=(rows,key)=>{check(new Set(rows.map(key)).size===rows.length,"conflicting_evidence");return rows};
  const states=(value,choices)=>{check(choices.includes(value));return value};
  const seg=x=>encodeURIComponent(sid(x));
  const nullable=(x,fn)=>x==null?null:fn(x);
  const row=(id,state,revision=null,at=null,count=null,reference=null)=>({id:sid(id),state:sid(state),revision,at,count,reference:nullable(reference,sid)});
  const report=(o,decision,evidence,gaps=[],coverage="complete")=>{
    check(evidence.length<=48,"read_limit");
    const answer={scope:o.scope,window:o.start===undefined?null:[o.start,o.end],decision,coverage,gaps,evidence};
    check(JSON.stringify(answer).length<=17500,"response_too_large");return answer;
  };
  const body=async(io,path,query={})=>(await io.get(path,query)).body;
  const graph=async(io,operation,variables)=>{const r=await io.graph(operation,variables);check(r&&(!r.errors||Array.isArray(r.errors)&&r.errors.length===0)&&r.data,"invalid_response");return r.data};
  const inWindow=(t,o)=>t>=o.start&&t<o.end;
  const ghState=x=>states(x.status,["completed","queued","in_progress","requested","waiting","pending"])!=="completed"?"pending":x.conclusion==="success"?"success":x.conclusion==="failure"?"failure":x.conclusion==="timed_out"?"failure":states(x.conclusion,["cancelled","skipped","neutral","action_required","stale","startup_failure"]);
  const glState=s=>s==="success"||s==="failed"?s==="failed"?"failure":s:states(s,["created","waiting_for_resource","preparing","pending","running","canceled","skipped","manual","scheduled"]);
  const ciState=s=>s==="success"||s==="failed"?s==="failed"?"failure":s:states(s,["running","not_run","canceled","failing","on_hold","error","unauthorized"]);
  // Select only completed attempts with verified full revision and time.
  function ciDecision(o,attempts,extra=[],deployment=null){
    unique(attempts,x=>x.id);
    const own=attempts.filter(x=>x.revision===o.expectedRevision&&x.at!==null&&inWindow(x.at,o));
    const known=own.filter(x=>["success","failure"].includes(x.state)).sort((a,b)=>a.at-b.at);
    const others=attempts.filter(x=>x.revision!==o.expectedRevision&&x.state==="success"&&x.at!==null&&inWindow(x.at,o));
    const evidence=[...attempts,...extra];
    if(!known.length)return report(o,"expected_revision_unverified",evidence,["no_completed_expected_revision"],"partial");
    if(known.some((a,i)=>i>0&&a.at===known[i-1].at&&a.state!==known[i-1].state))return report(o,"conflicting_evidence",evidence,["same_time_opposite_outcomes"],"partial");
    const last=known.at(-1), failed=known.some(x=>x.state==="failure"&&x.at<last.at);
    const unresolved=attempts.some(x=>x.revision===o.expectedRevision&&x.at===null)||own.some(x=>!["success","failure"].includes(x.state)&&x.at>=last.at);
    if(unresolved)return report(o,"expected_revision_pending",evidence,["later_attempt_unresolved"],"partial");
    if(last.state==="failure"){
      if(deployment?.state==="success"&&deployment.revision===o.expectedRevision)return report(o,"failed_revision_deployment_reported",evidence,["deployment_status_not_traffic"]);
      return report(o,others.some(x=>x.at>last.at)?"later_other_revision_not_recovery":"expected_revision_failed",evidence,deployment&&deployment.state==="unknown"?["deployment_status_missing"]:[],deployment&&deployment.state==="unknown"?"partial":"complete");
    }
    if(deployment&&deployment.revision!==o.expectedRevision)return report(o,"ci_green_deployment_other_revision",evidence);
    if(deployment&&deployment.state!=="success")return report(o,"ci_green_deployment_unconfirmed",evidence,["deployment_success_not_observed"],"partial");
    return report(o,failed?"same_revision_recovered":"expected_revision_success",evidence,deployment?["deployment_status_not_traffic"]:[]);
  }
  async function github(o,io){
    const root="/repos/"+seg(o.owner)+"/"+seg(o.repo), attempts=[];
    for(const a of o.attempts){
      const x=await body(io,root+"/actions/runs/"+a.run+"/attempts/"+a.attempt);
      identity(x.id,a.run);identity(x.run_attempt,a.attempt);identity(x.workflow_id,o.workflow);
      identity(x.repository?.full_name?.toLowerCase(),(o.owner+"/"+o.repo).toLowerCase());
      const state=ghState(x), at=time(x.updated_at);
      attempts.push(row(a.run+"."+a.attempt,state,sha(x.head_sha),at));
    }
    for(const a of attempts){const run=a.id.split(".")[0];check(attempts.filter(b=>b.id.split(".")[0]===run).every(b=>b.revision===a.revision),"conflicting_evidence");}
    const d=await body(io,root+"/deployments/"+o.deployment);
    identity(d.id,o.deployment);identity(d.environment,o.environment);
    const statuses=[];
    let more=true;
    for(let page=1;page<=2&&more;page++){
      const r=await io.get(root+"/deployments/"+o.deployment+"/statuses",{per_page:"20",page:String(page)});
      const items=arr(r.body,20);statuses.push(...items);
      const link=r.headers?.get("link")??"";
      more=/;\s*rel="next"/.test(link);
      if(items.length===20&&!link)more=true; // conservative bounded probe
    }
    if(more)return report(o,"deployment_unconfirmed",attempts,["status_page_limit"],"partial");
    unique(statuses,s=>numid(s.id));
    const sr=statuses.map(s=>row("deploy:"+d.id+":"+numid(s.id),states(s.state,["error","failure","inactive","in_progress","queued","pending","success"]),sha(d.sha),time(s.created_at)));
    const ordered=sr.filter(s=>s.at<o.end).sort((a,b)=>b.at-a.at);
    if(ordered.length>1&&ordered.some(s=>s.at===ordered[0].at&&s.state!==ordered[0].state))return report(o,"conflicting_evidence",[...attempts,...sr],["deployment_status_time_conflict"],"partial");
    const latest=ordered[0]??row("deploy:"+d.id,"unknown",sha(d.sha));
    return ciDecision(o,attempts,sr.length?sr:[latest],latest);
  }
  async function gitlab(o,io){
    const attempts=[];
    for(const id of o.pipelines){
      const p=await body(io,"/api/v4/projects/"+o.project+"/pipelines/"+id);
      identity(p.id,id);identity(p.project_id,o.project);identity(p.ref,o.ref);identity(p.source,o.pipelineSource);
      const state=glState(p.status);
      attempts.push(row("pipeline:"+id,state,sha(p.sha),nullable(["success","failure"].includes(state)?p.finished_at:p.updated_at,time)));
    }
    return ciDecision(o,attempts);
  }
  async function circleci(o,io){
    const attempts=[];
    for(const selected of o.workflows){
      const p=await body(io,"/api/v2/pipeline/"+seg(selected.pipeline));
      identity(p.id,selected.pipeline);identity(p.project_slug,o.projectSlug);
      const w=await body(io,"/api/v2/workflow/"+seg(selected.workflow));
      identity(w.id,selected.workflow);identity(w.pipeline_id,p.id);identity(w.project_slug,o.projectSlug);identity(w.name,o.workflowName);
      const state=ciState(w.status);
      attempts.push(row("workflow:"+w.id,state,sha(p.vcs?.revision),nullable(["success","failure"].includes(state)?w.stopped_at:w.created_at,time)));
    }
    return ciDecision(o,attempts);
  }
  function issueReport(o,rows){
    unique(rows,x=>x.id);
    const linked=rows.filter(x=>x.revision===o.expectedRevision);
    if(!linked.length)return report(o,"no_linked_commitments",rows,["no_explicit_change_reference"],"partial");
    if(linked.some(x=>x.state==="pending"||x.state==="canceled"))return report(o,"linked_commitment_open",rows);
    if(linked.some(x=>x.state==="unknown"))return report(o,"commitment_unverified",rows,["unknown_status"],"partial");
    return report(o,"linked_commitments_complete",rows);
  }
  async function linear(o,io){
    const rows=[];
    for(const i of o.issues){
      const x=(await graph(io,"linearIssue",{id:i.id})).issue;
      identity(x?.id,i.id);identity(x.team?.id,o.team);
      const s=states(x.state?.type,["triage","backlog","unstarted","started","completed","canceled"]);
      rows.push(row(i.id,s==="completed"?"done":s==="canceled"?"canceled":"pending",i.revision,time(x.updatedAt)));
    }
    return issueReport(o,rows);
  }
  async function jira(o,io){
    const rows=[];
    for(const i of o.issues){
      const x=await body(io,"/ex/jira/"+seg(o.cloud)+"/rest/api/3/issue/"+seg(i.id),{fields:"status,project,updated"});
      identity(x.id,i.id);identity(x.fields?.project?.id,o.project);
      const s=states(x.fields.status?.statusCategory?.key,["new","indeterminate","done"]);
      rows.push(row(i.id,s==="done"?"done":"pending",i.revision,time(x.fields.updated)));
    }
    return issueReport(o,rows);
  }
  function commReport(o,archived){
    const evidence=[row(o.channel,archived?"archived":"active")];
    if(o.receipt===null)return report(o,archived?"channel_archived_receipt_missing":"receipt_missing",evidence,["no_host_receipt"],"partial");
    identity(o.receipt.channel,o.channel);identity(o.receipt.change,o.change);
    evidence.push(row(o.receipt.id,"host_receipt",null,o.receipt.at));
    if(o.receipt.at<o.start||o.receipt.at>=o.end)return report(o,"receipt_outside_window",evidence,["receipt_outside_window"],"partial");
    return report(o,o.receipt.at>o.deadline?"receipt_late":"receipt_on_time",evidence,archived?["channel_now_archived","receipt_not_acknowledgment"]:["receipt_not_acknowledgment"]);
  }
  async function slack(o,io){
    const x=await body(io,"/api/conversations.info",{channel:o.channel});
    if(x.ok!==true)fail(["missing_scope","not_authed","invalid_auth","access_denied"].includes(x.error)?"access_denied":x.error==="ratelimited"?"rate_limited":"upstream_failed");
    identity(x.channel?.id,o.channel);identity(x.channel.context_team_id,o.team);
    check(x.channel.is_im===false&&x.channel.is_mpim===false,"scope_mismatch");
    return commReport(o,bool(x.channel.is_archived));
  }
  async function teams(o,io){
    const x=await body(io,"/v1.0/teams/"+seg(o.team)+"/channels/"+seg(o.channel),{"$select":"id,isArchived"});
    identity(x.id,o.channel);return commReport(o,bool(x.isArchived));
  }
  async function kubernetes(o,io){
    const x=await body(io,"/apis/apps/v1/namespaces/"+seg(o.namespace)+"/deployments/"+seg(o.deployment));
    identity(x.metadata?.namespace,o.namespace);identity(x.metadata?.name,o.deployment);identity(x.metadata?.uid,o.uid);
    const generation=integer(x.metadata.generation), observed=nullable(x.status?.observedGeneration,integer), desired=integer(x.spec?.replicas);
    const available=nullable(x.status?.availableReplicas,integer), updated=nullable(x.status?.updatedReplicas,integer), total=nullable(x.status?.replicas,integer);
    const e=[row("generation","desired",null,null,generation),row("observed","controller",null,null,observed),row("desired","replicas",null,null,desired),row("available","replicas",null,null,available),row("updated","replicas",null,null,updated),row("total","replicas",null,null,total)];
    if(generation!==o.generation)return report(o,"unexpected_generation",e);
    if(observed!==generation||[available,updated,total].includes(null))return report(o,"rollout_unverified",e,["stale_or_missing_controller_status"],"partial");
    if(available>total||updated>total)return report(o,"conflicting_evidence",e,["replica_counts_conflict"],"partial");
    if(available<desired)return report(o,"available_capacity_below_desired",e);
    if(updated!==desired||total!==updated)return report(o,"old_or_extra_replicas_present",e);
    return report(o,desired===0?"scaled_to_zero":"rollout_capacity_met",e);
  }
  async function google(o,io){
    const name="projects/"+o.project+"/locations/"+o.location+"/services/"+o.service;
    const x=await body(io,"/v2/"+name);identity(x.name,name);
    const gen=sid(x.generation), observed=nullable(x.observedGeneration,sid);
    check(/^\d+$/.test(gen)&&(observed===null||/^\d+$/.test(observed)));
    // The service may report a short revision name or a fully qualified name.
    // Never accept a qualified revision from another service.
    const revision=value=>{
      const v=sid(value),prefix=name+"/revisions/";
      if(v.includes("/")){check(v.startsWith(prefix),"scope_mismatch");const short=v.slice(prefix.length);check(/^[a-z0-9-]+$/.test(short));return short}
      check(/^[a-z0-9-]+$/.test(v));return v;
    };
    const expectedRevision=revision(o.expectedRevision);
    const latest=nullable(x.latestCreatedRevision,revision),ready=nullable(x.latestReadyRevision,revision);
    const e=[row("latest",latest===expectedRevision?"expected":"other",null,null,null,latest),row("ready",ready===expectedRevision?"expected":"other",null,null,null,ready)];
    const reconciling=nullable(x.reconciling,bool);
    if(reconciling!==false||gen!==observed)return report(o,"rollout_unverified",e,["reconciliation_or_stale_generation"],"partial");
    const expectedIsLatest=latest===expectedRevision&&ready===expectedRevision;
    if(x.trafficStatuses==null)return report(o,"traffic_unverified",e,["traffic_status_missing"],"partial");
    const traffic=arr(x.trafficStatuses,20).map(t=>({rev:revision(t.revision),tag:nullable(t.tag,sid),percent:integer(t.percent??0)}));
    unique(traffic,t=>[t.rev,t.tag??""].join("|"));
    let sum=0,expected=0;
    for(const t of traffic){check(t.percent<=100);sum+=t.percent;if(t.rev===expectedRevision)expected+=t.percent;e.push(row(t.rev,"reported_traffic_percent",null,null,t.percent,t.tag))}
    if(sum!==100)return report(o,"traffic_unverified",e,["traffic_allocation_not_complete"],"partial");
    if(!expectedIsLatest)return report(o,expected>0?"expected_revision_nonlatest_reported_traffic":"expected_revision_nonlatest_no_reported_traffic",e,["latest_revision_not_proof_of_readiness","allocation_not_measured_requests"]);
    return report(o,expected===100?"expected_revision_full_reported_traffic":expected===0?"expected_revision_ready_no_traffic":"expected_revision_partial_reported_traffic",e,["allocation_not_measured_requests"]);
  }
  async function azure(o,io){
    const path="/subscriptions/"+o.subscription+"/resourceGroups/"+o.group+"/providers/Microsoft.App/containerApps/"+o.app;
    const query={"api-version":"2025-07-01"};
    const x=await body(io,path,query);identity(x.id?.toLowerCase(),path.toLowerCase());
    const p=x.properties,latest=nullable(p?.latestRevisionName,sid),ready=nullable(p?.latestReadyRevisionName,sid);
    const running=nullable(p?.runningStatus,sid),provision=nullable(p?.provisioningState,sid);
    const e=[row("latest",latest===o.expectedRevision?"expected":"other",null,null,null,latest),row("ready",ready===o.expectedRevision?"expected":"other",null,null,null,ready),row("app",running??"unknown"),row("provisioning",provision??"unknown")];
    const rp=path+"/revisions/"+seg(o.expectedRevision);
    const revision=await body(io,rp,query);identity(revision.id?.toLowerCase(),rp.toLowerCase());identity(revision.name,o.expectedRevision);
    const q=revision.properties,active=nullable(q?.active,bool),replicas=nullable(q?.replicas,integer),traffic=nullable(q?.trafficWeight,integer);
    const health=nullable(q?.healthState,sid),state=nullable(q?.runningState,sid),provisioned=nullable(q?.provisioningState,sid);
    if(traffic!==null)check(traffic<=100);
    e.push(row("revision",active===null?"unknown":active?"active":"inactive",null,null,replicas,o.expectedRevision),row("traffic","reported_weight",null,null,traffic),row("health",health??"unknown"),row("running",state??"unknown"),row("revision_provisioning",provisioned??"unknown"),row("minimum","host_requirement",null,null,o.minimumReplicas));
    if(active===false&&traffic>0)return report(o,"conflicting_evidence",e,["inactive_with_traffic"],"partial");
    if(active===false)return report(o,"expected_revision_inactive",e);
    if(health==="Unhealthy"||state==="Failed"||state==="Degraded"||provisioned==="Failed")return report(o,"expected_revision_unhealthy",e);
    if([active,replicas,traffic,health,state,provisioned,running,provision].includes(null))return report(o,"revision_capacity_unverified",e,["missing_revision_state"],"partial");
    if(provisioned!=="Provisioned"||provision!=="Succeeded")return report(o,"revision_provisioning_unverified",e,["not_provisioned"],"partial");
    if(replicas<o.minimumReplicas)return report(o,"expected_revision_capacity_below_minimum",e);
    if(replicas===0&&o.minimumReplicas===0)return report(o,"expected_revision_reported_zero_replicas",e,["scale_to_zero_or_no_ready_pods","allocation_not_measured_requests"],"partial");
    if(health!=="Healthy"||state!=="Running"||running!=="Running")return report(o,"revision_health_unverified",e,["health_or_running_not_confirmed"],"partial");
    return report(o,traffic===0?"expected_revision_ready_no_traffic":"expected_revision_reported_capacity_and_traffic",e,["revision_health_not_per_pod_probe","allocation_not_measured_requests"]);
  }
  async function digitalocean(o,io){
    const path="/v2/apps/"+seg(o.app),a=(await body(io,path)).app;
    identity(a?.id,o.app);
    const d=(await body(io,path+"/deployments/"+seg(o.expectedDeployment))).deployment;
    identity(d?.id,o.expectedDeployment);
    const phase=sid(d.phase), active=nullable(a.active_deployment?.id,sid);
    const e=[row(d.id,phase),...(active?[row(active,"reported_active")]:[])];
    if(active===d.id&&phase==="ACTIVE")return report(o,"expected_deployment_reported_active",e,["replica_health_unverified"],"partial");
    if(active===d.id)return report(o,"conflicting_evidence",e,["active_id_phase_conflict"],"partial");
    return report(o,active&&phase==="ERROR"?"old_deployment_active_expected_failed":"expected_deployment_not_active",e);
  }
  async function railway(o,io){
    const s=(await graph(io,"railwayService",{id:o.service})).service;
    identity(s?.id,o.service);identity(s.projectId,o.project);
    const i=(await graph(io,"railwayInstance",{serviceId:o.service,environmentId:o.environment})).serviceInstance;
    identity(i?.id,o.instance);
    const desired=integer(i.numReplicas),d=i.latestDeployment;
    const e=[row(i.id,"configured_replicas",null,null,desired)];
    if(!d)return report(o,"deployment_unverified",e,["no_latest_deployment"],"partial");
    e.push(row(sid(d.id),sid(d.status),null,time(d.createdAt)));
    if(d.id!==o.expectedDeployment)return report(o,"latest_deployment_other_id",e);
    if(["FAILED","CRASHED"].includes(d.status))return report(o,"expected_deployment_failed",e);
    return report(o,d.status==="SUCCESS"?"expected_deployment_reported_success":"deployment_unverified",e,["effective_replicas_and_traffic_unverified"],"partial");
  }
  async function render(o,io){
    const path="/v1/services/"+seg(o.service),s=await body(io,path);identity(s.id,o.service);
    const e=[];
    for(const id of o.deployments){
      const d=await body(io,path+"/deploys/"+seg(id));identity(d.id,id);
      const revision=nullable(d.commit?.id,sha);
      const state=states(d.status,["created","queued","build_in_progress","update_in_progress","live","deactivated","build_failed","update_failed","canceled","pre_deploy_in_progress","pre_deploy_failed"]);
      e.push(row(id,state,revision));
    }
    const expected=e.find(r=>r.id===o.expectedDeployment);
    check(expected,"invalid_config");
    if(expected.revision!==o.expectedRevision)return report(o,"deployment_revision_unverified",e,["revision_mismatch_or_missing"],"partial");
    if(expected.state==="live")return report(o,"expected_deployment_reported_live",e,["replica_health_unverified"],"partial");
    const old=e.some(r=>r.id!==expected.id&&r.state==="live"&&r.revision!==null&&r.revision!==o.expectedRevision);
    return report(o,old&&["build_failed","update_failed","pre_deploy_failed"].includes(expected.state)?"old_revision_live_expected_failed":"expected_deployment_not_live",e);
  }
  async function fly(o,io){
    const e=[];
    for(const id of o.machines){
      const x=await body(io,"/v1/apps/"+seg(o.app)+"/machines/"+seg(id));identity(x.id,id);
      const digest=x.image_ref?.digest;
      if(digest!=null)check(/^sha256:[0-9a-f]{64}$/.test(digest));
      const state=sid(x.state), checks=x.checks==null?null:arr(x.checks,20);
      const match=digest===o.image;
      e.push(row(id,state,null,null,checks===null?null:checks.filter(c=>c.status==="passing").length));
      e.push(row(id+":image",digest==null?"unknown":match?"expected":"other",null,null,null,digest??null));
      if(checks?.length)e.push(row(id+":checks",checks.every(c=>c.status==="passing")?"all_passing":"not_all_passing",null,null,checks.length));
    }
    const healthy=o.machines.filter(id=>e.find(r=>r.id===id)?.state==="started"&&e.find(r=>r.id===id+":image")?.state==="expected"&&e.find(r=>r.id===id+":checks")?.state==="all_passing").length;
    const knownBad=o.machines.filter(id=>e.find(r=>r.id===id)?.state!=="started"||e.find(r=>r.id===id+":image")?.state==="other"||e.find(r=>r.id===id+":checks")?.state==="not_all_passing").length;
    e.push(row("healthy","selected_expected_with_checks",null,null,healthy),row("minimum","host_requirement",null,null,o.minimum));
    return report(o,healthy>=o.minimum?"selected_capacity_met":o.machines.length-knownBad<o.minimum?"selected_capacity_below_minimum":"selected_capacity_unverified",e,healthy>=o.minimum||o.machines.length-knownBad<o.minimum?[]:["missing_check_or_image_evidence"],healthy>=o.minimum||o.machines.length-knownBad<o.minimum?"complete":"partial");
  }
  const operations={github,gitlab,circleci,linear,jira,slack,teams,kubernetes,google,azure,digitalocean,railway,render,fly};
  return {operations,ciDecision,report,check};
})();
export const { operations, ciDecision, report, check } = core;
