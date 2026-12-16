const now = 1700000000;
const aws = {accountId:"123456789012",region:"us-east-1"};
const base = {scope:"west",map:"mapA",at:now-60,complete:true};
const ledger = {partition:"first",unit:"jobs",complete:true,admitted:8,completed:6,otherTerminal:0};
const db = "orders-db";
const events = Array.from({length:24},(_,i) => ({
  id:"e"+i,atMs:(now-(i<10?7200:3600)+i*10)*1000,
  category:i<2 || (i>=10 && i<18) ? "maintenance" : "backup",
}));
const reference = {id:"X",type:"finding"};
const first = {id:"A",complete:true,refs:[reference]};
const detectorId = "1234567890abcdef1234567890abcdef";
const selected = ["A","B"].map(id => ({id,findingId:id.toLowerCase().repeat(32)}));
const macieIds = ["A","B","C"].map((id,i) => ({id,findingId:"abcd1234-e5f6-4567-abcd-00000000000"+i}));
const filters = {status:["ACTIVE"],severity:["HIGH"],fixAvailable:["YES"],exploitAvailable:["NO"]};
const ticket = {status:"ACTIVE",severity:"HIGH",fixAvailable:"YES",exploitAvailable:"NO"};
function fixture(service,operation,make) {
  return async request => {
    if (request.service !== service || request.operation !== operation) throw Error("Unexpected AWS read");
    return make(request.input);
  };
}
export const tasks = {
  "aws-lambda/event_source_triage":{
    now,query:{},options:{scope:"west",sources:[{id:"queueA",
      before:{...ledger,start:now-7200,end:now-3600,opening:10,closing:12},
      after:{...ledger,start:now-3600,end:now,opening:9,closing:11},
    }]},
    question:"Do the two hourly job ledgers for queue A agree at handoff?",
    requires:"Export disjoint opening, admitted, completed, other terminal and closing counts for each partition and interval.",
    expected:{"rows.0.beforeResidual":0,"rows.0.afterResidual":0,"rows.0.boundaryDifference":3},
  },
  "aws-lambda/function_health_snapshot":{
    now,query:{},options:{id:"worker",functionName:"sample-worker",version:"5",graceSeconds:300,deployment:{...aws,functionName:"sample-worker",version:"5",
      completedAt:now-360,sampledAt:now-240,requested:20,allocated:15}},
    question:"Has the worker reached 20 provisioned executions after five minutes?",
    requires:"Supply the deployment completion and a prior sample for the same version and unchanged request. Two points cannot prove continuous readiness.",
    mock:fixture("lambda","get-provisioned-concurrency-config",() => ({
      RequestedProvisionedConcurrentExecutions:20,AllocatedProvisionedConcurrentExecutions:20,Status:"READY",
    })),
    expected:{state:"ready",deficit:0,priorAllocated:15,allocated:20},
  },
  "aws-lambda/function_url_exposure":{
    now,query:{},options:{functions:["sample-a","sample-b"],policies:{...aws,at:now-60,functions:[
      {id:"A",name:"sample-a",complete:true,statements:[{id:"onlyUrl",action:"url",effect:"Allow",applicability:"broad"}]},
      {id:"B",name:"sample-b",complete:true,statements:[]},
    ]}},
    question:"Which selected function has only one of the two broad declarations?",
    requires:"Normalize resource policy statements for each unqualified function and attest completeness. Effective access is outside scope.",
    mock:fixture("lambda","get-function-url-config",({FunctionName}) => ({
      FunctionUrl:"https://"+FunctionName.at(-1).repeat(26)+".lambda-url.us-east-1.on.aws/",
      CreationTime:"2023-11-10T00:00:00.000+0000",LastModifiedTime:"2023-11-11T00:00:00.000+0000",
      AuthType:"NONE",FunctionArn:"arn:aws:lambda:us-east-1:123456789012:function:"+FunctionName,
    })),
    expected:{"rows.0.state":"url_only","rows.0.urlAllows":["onlyUrl"],"rows.1.state":"absent",
      "captureWindow.ageRemainingSeconds":240,"captureWindow.refresh":[]},
  },
  "aws-rds/db_event_log":{
    now,query:{},options:{id:"orders",name:db,end:now,seconds:3600,records:{
      ...aws,name:db,start:now-7200,end:now,complete:true,events:[...events,events[10]],
    }},
    question:"Which event category drove the net increase for orders over the last two hours?",
    requires:"Use a stable DB identity. Supply a keyed occurrence export for distinct counts or omit it for provider row counts only.",
    mock:fixture("rds","describe-events",({Marker}) => ({
      ...(Marker ? {} : {Marker:"next"}),
      Events:(Marker ? events.slice(10) : events.slice(0,10)).map(e => ({
        SourceType:"db-instance",SourceIdentifier:db,SourceArn:"arn:aws:rds:us-east-1:123456789012:db:"+db,
        Date:new Date(e.atMs).toISOString(),EventCategories:[e.category],
      })),
    })),
    expected:{basis:"distinct_keys",pages:2,duplicates:1,before:10,after:14,delta:4,
      "categories.0.category":"maintenance","categories.0.delta":6,"categories.1.delta":-2,
      "movement.deliveries.repeatsAfter":1,"movement.attribution.firstRequired":["maintenance"]},
  },
  "aws-security-ext/detective_finding_groups":{
    now,query:{},options:{
      before:{...base,cases:[first,{id:"B",complete:false,refs:[{id:"X",type:"group"}]}]},
      after:{...base,at:now,cases:[first,{id:"B",complete:true,refs:[reference]}]},
    },
    question:"Is the shared finding reference between investigations A and B new?",
    requires:"Supply two authorized exports with the same alias map and separate case and reference coverage.",
    expected:{"shared.0.reference.type":"finding","shared.0.state":"first_seen_history_uncertain",priorPartial:["B"],
      "pairReview.observed.minimumFiles":1,"pairReview.observed.choices":2},
  },
  "aws-security-ext/macie_finding_summary":{
    now,query:{},options:{complete:true,minimum:"High",
      selected:macieIds,
      buckets:[{id:"A",name:"sample-a",threshold:3},{id:"B",name:"sample-b",threshold:3}]},
    question:"Could the existing alert with missing attribution change either bucket's threshold result?",
    requires:"Select existing Macie alert IDs, map aliases to buckets and declare whether this list covers the review.",
    mock:fixture("macie2","get-findings",({findingIds}) => ({
      findings:findingIds.map(id => ({...aws,id,severity:{description:"High"},
        resourcesAffected:id === macieIds[2].findingId ? {} : {s3Bucket:{name:"sample-a"}}})),
    })),
    expected:{"buckets.0.state":"indeterminate","buckets.0.review.0.id":"C","buckets.0.review.0.missing":["bucket"],
      "buckets.1.state":"below","buckets.1.maximum":1},
  },
  "aws-security/guardduty_finding_details":{
    now,query:{},options:{cutoff:7,selected,detectorId,previous:{...aws,detectorId,at:now-3600,complete:true,
      findings:[{findingId:selected[0].findingId,severity:6},{findingId:selected[1].findingId,severity:8}]}},
    question:"Which selected GuardDuty alerts crossed seven since the last review?",
    requires:"Provide stable alert IDs and the prior detector review including coverage. No search for additional alerts.",
    mock:fixture("guardduty","get-findings",({DetectorId,FindingIds}) => ({
      Findings:FindingIds.map(Id => ({Id,AccountId:aws.accountId,Region:aws.region,
        Arn:`arn:aws:guardduty:${aws.region}:${aws.accountId}:detector/${DetectorId}/finding/${Id}`,
        Type:"Recon:IAMUser/UserPermissions",Resource:{ResourceType:"AccessKey"},SchemaVersion:"2.0",
        CreatedAt:new Date((now-7200)*1000).toISOString(),
        Severity:Id === selected[0].findingId ? 7 : 8,UpdatedAt:new Date((now-30)*1000).toISOString()})),
    })),
    expected:{"rows.0.state":"crossed_up","rows.1.state":"still_above","rows.1.updatedSinceReview":true,
      "reviewWorkload.net.minimum":1,"reviewWorkload.net.maximum":1},
  },
  "aws-security/vulnerability_triage":{
    now,query:{},options:{filters,alerts:{...base,rows:[{id:"A",...ticket},{id:"B",...ticket}]},
      roster:{...base,rows:[{id:"A",owner:"teamA",dueAt:now-86400}]}},
    question:"Which existing review tickets are overdue and which need assignment?",
    requires:"Import existing normalized alert and assignment exports with stable aliases, explicit filters, due dates and coverage.",
    expected:{"rows.0.state":"overdue","rows.0.owner":"teamA","rows.1.state":"unassigned",assignmentHistory:null},
  },
};
