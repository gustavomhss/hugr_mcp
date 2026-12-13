const now=1700000000;
const base={now,query:{}};
const organization="acme",projectId="123";
const root="/api/0/organizations/acme/issues/";
const iso=t=>new Date(t*1000).toISOString();
const page=(body,next)=>({body,headers:new Headers({
  link:'<https://sentry.io/>; rel="next"; results="'+Boolean(next)+'"'+(next ? '; cursor="'+next+'"' : ""),
})});
const issue=(id,project=projectId)=>({id,project:{id:project},status:"unresolved"});
const event=(eventID,time)=>({eventID,dateCreated:iso(time),projectID:projectId,groupID:"77"});
const incident="I1";

export const tasks={
  "sentry/error_backlog_overview":{
    ...base,options:{organization,projectId,days:30},
    question:"Which open issues need an owner, cleanup review or date confirmation?",
    requires:"An authorized project and lookback. Up to 12 recently seen issues across environments, with bounded event and assignment history.",
    async mock({path}) {
      if (path===root) return page([1,31,null].map((days,i)=>({
        ...issue(String(77+i)),assignedTo:null,lastSeen:days===null ? null : iso(now-days*86400),
      })));
      if (path===root+"77/events/") return page(Array.from({length:50},(_,i)=>
        event(i.toString(16).padStart(32,"0"),now-86400-i)));
      if (path.endsWith("/events/")) return page([]);
      if (path.endsWith("/activities/")) return page({activity:[
        {type:"unassigned",dateCreated:iso(now-1000)},{type:"first_seen",dateCreated:iso(now-40*86400)},
      ]});
      throw Error("unexpected_path");
    },
    expected:{"issues.0.action":"triage","issues.0.recentEvents":50,"issues.1.action":"cleanup_review",
      "issues.2.action":"confirm","issues.0.latestChange":"unassigned"},
  },
  "sentry/incident_triage":{
    ...base,options:{report:"reportA",incidents:["I1","I2"].map(i=>({incident:i,returnedIncident:i,rule:"R7"})),
      rules:[{requested:"R7",returned:"R8",outcome:"found"}]},
    question:"Which rule recheck could resolve both uncertain incident links?",
    requires:"One report of incident references and requested versus returned rule IDs. Only explicit negative lookups support absence.",
    expected:{"recheck.0.rule":"R7","recheck.0.affected":2,"incidents.0.reason":"rule_mismatch",confirmedAbsent:0},
  },
  "sentry/issue_triage_and_forensics":{
    ...base,options:{organization,projectId,issueId:"77",start:now-300,end:now,toleranceSeconds:5},
    question:"Which listed event has the newest trustworthy timestamp within five seconds of its detail?",
    requires:"One authorized issue and project, interval and clock tolerance. Compares at most 20 events across environments.",
    async mock({path}) {
      if (path===root+"77/") return page(issue("77"));
      const a="a".repeat(32),b="b".repeat(32);
      if (path===root+"77/events/") return page([event(a,now-100),event(b,now-20)]);
      if (path===root+"77/events/"+a+"/") return page(event(a,now-95));
      if (path===root+"77/events/"+b+"/") return page(event(b,now-14));
      throw Error("unexpected_path");
    },
    expected:{selected:"e3ba3f5f43b92602683c19a","events.0.reason":"clock_difference","events.0.offsetUs":6000000,
      "events.1.offsetUs":5000000},
  },
  "sentry/postmortem_builder":{
    ...base,options:{incident,transitions:[
      {record:"t1",source:"timeline",incident,milestone:"detected",at:now-3600},
      {record:"t2",source:"timeline",incident,milestone:"acknowledged",at:now-3300},
      {record:"t3",source:"timeline",incident,milestone:"mitigated",at:now-2400},
      {record:"t4",source:"review",incident,milestone:"mitigated",at:now-1200},
      {record:"t5",source:"timeline",incident,milestone:"resolved",at:now},
    ]},
    question:"Can we rank the phases when two records disagree on mitigation time?",
    requires:"Explicit incident milestones from comparable timestamped records. No inference from status or logs.",
    expected:{"milestones.2.state":"conflict",totalSeconds:3600,longest:[],"durations.0.seconds":300},
  },
  "sentry/pre_deploy_baseline_snapshot":{
    ...base,options:{organization,release:"v2",environment:"prod",limit:10,manifest:[
      {project:"A",projectId:"123"},{project:"B",projectId:"456"},{project:"C",projectId:null},
    ]},
    question:"Which deployment projects exceed ten open issues, and do we have an exact baseline?",
    requires:"The release manifest, environment and project IDs available before rollout. Release labels the baseline, without filtering out older issues.",
    async mock({query}) {
      if (query.project==="123") return page(Array.from({length:10},(_,i)=>issue(String(i+1))));
      if (query.project==="456" && query.cursor==="next") return page([issue("21","456")],"more");
      if (query.project==="456") return page(Array.from({length:10},(_,i)=>issue(String(i+11),"456")),"next");
      throw Error("unexpected_project");
    },
    expected:{missing:["C"],aboveLimit:["B"],minimumTotal:21,exactTotal:null,"projects.1.basis":"at_least"},
  },
  "sentry/prevent_security_context":{
    ...base,options:{repository:"A",batches:[
      {batch:"one",repository:"A",findings:["F1","F2"].map(finding=>({finding,state:"resolved",severity:"low"}))},
      {batch:"two",repository:"B",findings:[{finding:"F3",state:"pending",severity:"critical"}]},
    ]},
    question:"Does the pending label belong to the repository under review?",
    requires:"Authorized offline batches with source repository aliases and existing labels only. No scan or inference about exposure.",
    expected:{"inScope.pending":[],"inScope.resolved":2,review:["two"],"batches.1.summary.pendingCritical":1},
  },
  "sentry/replay_evidence_harvest":{
    ...base,options:{synthetic:true,example:"A",errors:{example:"A",rows:["E1"]},
      links:{example:"A",rows:[{error:"E1",issue:"I7"}]},index:{example:"B",rows:["I7"]}},
    question:"Does a matching issue key from a different synthetic example confirm the error link?",
    requires:"Three synthetic fixture lists with independent origin labels. No real session information.",
    expected:{sourceGaps:["index"],collisions:["I7"],confirmed:[],"checks.0.result":"source_gap"},
  },
};
