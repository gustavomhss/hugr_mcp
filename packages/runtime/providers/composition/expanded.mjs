// Operations reviews over existing diagnostic contracts. The host attests
// cross-provider references. Every query additionally checks answer fields.
const source = (id,...checks) => ({id,checks});
const eq = (field,value) => ({field,op:"eq",value});
const guard = (field,value=true) => ({...eq(field,value),guard:true});
const gt = field => ({field,op:"gt",value:0});
const count = (rows,...where) => ({rows,where,aggregate:"count",op:"gt",value:0});
const time = (...pairs) => ({kind:"time",fields:pairs.map(([id,field])=>({id,field}))});
const identity = (...pairs) => ({kind:"identity",fields:pairs.map(([id,field,check])=>(
  check === undefined ? {id,field} : {id,field,check}))});
const query = (id,question,scope,steps,align,extra={}) => ({
  id,question,scope,plan:{version:2,linked:true,match:"all",steps,align,...extra},
});
const observe = "cloudflare/incident_triage";
const network = "cloudflare/emergency_network_triage";
const traffic = "cloudflare/weekly_threat_landscape";
const notice = "cloudflare/bgp_anomaly_investigation";
const settings = "vercel/edge_config_investigation";
const controls = "vercel/firewall_incident_state";
const exceptions = "vercel/firewall_bypass_audit";
const certificates = "vercel/ssl_cert_health";
const readers = "stripe/terminal_fleet_audit";
const status = "pagerduty/status_post_ready";
const fields = "pagerduty/required_field_audit";
const topology = "pagerduty/service_topology_snapshot";
const campaign = "cloudflare/campaign_ioc_investigation";
const message = "cloudflare/threat_triage";
const pool = "supabase/replica_scale_readiness";
const connectivity = "supabase/network_threat_view";
const policy = "supabase/jwt_rotation_scope";
const hooks = "vercel/webhook_registration_check";
const backlog = "sentry/error_backlog_overview";
const problems = "sentry/pre_deploy_baseline_snapshot";
const interrupted = () => source(observe,guard("interruptionsComplete"),gt("interruptedMinutes"));
const overdue = () => source(status,eq("updates[].state","overdue"));
const notices = () => source(notice,guard("inventoryComplete"),guard("noticesComplete"),
  count("timeline",eq("classification","coincides")));

export function expandedCatalog() {
  return [
    query("release_policy_review",
      "Did the release add configuration keys while a policy deviation persisted and an exception expired?",
      "Select the release and both policy snapshots for the project. Match exception capture to the final snapshot. The three signals can involve separate controls.", [
        source(settings,guard("complete"),count("rows",eq("state","added"))),
        source(controls,count("rows",eq("state","persistent_deviation"))),
        source(exceptions,guard("complete"),count("rows",eq("approval","expired"))),
      ],["project",time([controls,"through"],[exceptions,"at"])],{
        hypotheses:[
          {name:"control_drift",support:[{id:controls,check:0},{id:exceptions,check:1}]},
          {name:"configuration_change",support:[{id:settings,check:1}]},
        ],
      }),
    query("checkout_continuity",
      "At the end of an interrupted checkout window, was the bound certificate expired while multiple readers changed stores?",
      "Use one store fleet and an explicit mapping to the checkout service. Reader movement alone cannot establish payment failure.", [
        interrupted(),source(certificates,count("rows",eq("state","expired"))),
        source(readers,guard("partial",false),count("readers",eq("result","moved"))),
      ],[identity([observe,"monitor"],[certificates,"service",0]),
        time([observe,"window.end"],[certificates,"at"],[readers,"observedAt"])],{
        sets:[{name:"moved_readers",operation:"dedup",left:{id:readers,rows:"readers",key:"reader",where:[eq("result","moved")]},op:"gt",value:1}],
      }),
    query("incident_owner_review",
      "Does the overdue incident's service lack a required field and have an observed route to the selected dependency?",
      "Select a single dependency focus. Positive paths are evidence of a connection, never of exhaustive reachability or failure propagation.", [
        overdue(),source(fields,guard("classificationCoverage","complete"),count("backlog",eq("state","missing"))),
        source(topology,count("paths")),
      ],[identity([status,"service"],[fields,"service",1])]),
    query("traffic_denominator_review",
      "Did the monitored category's share rise despite fewer events in a window with an interruption and routing notice?",
      "Compare consistent event counts over the same window. Changes in traffic composition can move percentages independently of incident severity.", [
        source(traffic,guard("previousCounts","consistent"),guard("currentCounts","consistent"),
          gt("changePoints"),{field:"changeOccurrences",op:"lt",value:0}),notices(),interrupted(),
      ],["start","end"].map(k=>time([traffic,"current.window."+k],[observe,"window."+k],[notice,"window."+k]))),
    query("routing_review",
      "Did the final routing comparison introduce ambiguity by the end of a window with a routing notice and measured interruption?",
      "Map the account and route inventory to the monitored service. Review tunnel ownership before interpreting the changed path.", [
        source(network,guard("routesComplete"),guard("tunnelsComplete"),count("routes",eq("change","new_ambiguity"))),
        notices(),interrupted(),
      ],[time([network,"after"],[notice,"window.end"],[observe,"window.end"]),
        time([notice,"window.start"],[observe,"window.start"])]),
    query("incident_follow_up",
      "At the missed update cutoff, does the selected campaign have open issues while a message review still depends on expired findings?",
      "Use one reviewed incident and account. The operator maps this campaign and message to the incident. Pending evidence cannot establish a verdict.", [
        overdue(),source(campaign,guard("issuesComplete"),guard("indicatorsComplete"),count("followUp",eq("status","open"))),
        source(message,guard("historyComplete"),guard("findingsComplete"),gt("pending"),count("references",eq("status","expired"))),
      ],[time([status,"cutoff"],[message,"asOf"])]),
    query("replica_change_review",
      "Does the replica proposal exceed pool capacity while the address proposal removes coverage and an active function differs from policy?",
      "Review pool, address and function policies for the same Supabase project. Coverage changes concern the selected inventory only.", [
        source(pool,eq("plan","exceeds"),count("pools",gt("overBy"))),
        source(connectivity,guard("coverage","complete"),guard("baselineCoverage","complete"),count("changes",eq("result","leaves"))),
        source(policy,count("functions",eq("status","ACTIVE"),eq("result","deviation"))),
      ],["checkedAt"]),
    query("release_reporting_review",
      "Does a release with an above-limit project also have unowned active errors and a deployment webhook to check?",
      "Bind the deployment notification project to the release and backlog. Review its event list separately before assuming that notifications were delivered.", [
        source(hooks,count("rows",eq("observed",true))),
        source(problems,{field:"aboveLimit",op:"count_gt",value:0}),
        source(backlog,guard("moreIssues",false),count("issues",eq("owner","unassigned"),gt("recentEvents"))),
      ],[time([hooks,"at"],[problems,"observedAt"],[backlog,"end"])]),
  ];
}
