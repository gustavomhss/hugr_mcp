// Isolated deterministic OPS-10; normalized evidence only, no external effects.
function obj(x){return x!==null&&typeof x==="object"&&!Array.isArray(x);}

function int(x,min,max){return Number.isSafeInteger(x)&&x>=min&&x<=max;}

function time(x){return int(x,0,4102444799);}

function alias(x){return typeof x==="string"&&/^[A-Za-z0-9][A-Za-z0-9_-]{0,23}$/.test(x);}

function ref(x){return typeof x==="string"&&/^[A-Za-z0-9][A-Za-z0-9_-]{0,39}$/.test(x);}

function arr(x,max){return Array.isArray(x)&&x.length<=max;}

function unique(x){return new Set(x).size===x.length;}

function cmp(a,b){return a<b?-1:a>b?1:0;}

function coverage(x){return ["complete","partial"].includes(x);}

function key(id,channel){return id+"/"+channel;}

function order(a,b){return a.due-b.due||((a.kind==="transfer"?0:1)-(b.kind==="transfer"?0:1))||cmp(a.key,b.key);}

function normalized(rows,fields){
 const m=new Map();
 for(const row of rows){
  const value=fields.map(k=>row[k]);
  if(m.has(row.id)){
   if(JSON.stringify(m.get(row.id).value)!==JSON.stringify(value))return null;
  }else m.set(row.id,{value,row});
 }
 return [...m.values()].map(x=>x.row).sort((a,b)=>cmp(a.id,b.id));
}

function validCore(x){
 const s=x?.scope;
 return obj(x)&&obj(s)&&alias(s.tenant)&&alias(s.environment)&&alias(s.service)&&alias(s.policyId)&&time(s.start)&&time(s.end)&&s.start<s.end&&time(x.asOf)&&x.asOf===s.end&&time(x.openedAt)&&s.start<=x.openedAt&&x.openedAt<=x.asOf&&alias(x.incidentId)&&alias(x.shiftId)&&time(x.nextShiftAt)&&x.nextShiftAt>=x.asOf&&arr(s.authorizedAccounts,8)&&s.authorizedAccounts.length>0&&s.authorizedAccounts.every(alias)&&unique(s.authorizedAccounts)&&obj(x.sourceStatus)&&typeof x.scheduleComplete==="boolean"&&(x.deliveryRequired===undefined||(arr(x.deliveryRequired,32)&&unique(x.deliveryRequired)&&x.deliveryRequired.every(v=>typeof v==="string"&&v.split("/").length<=2&&v.split("/").every(alias))));
}

function transfer(x){
 const h=x.handoff,b=x.transferBinding;
 if(!obj(b)||!alias(b.transfer)||b.incidentId!==x.incidentId||b.shiftId!==x.shiftId)return {error:"incident_transfer_unbound",action:"verify_binding"};
 if(!obj(h)||!obj(h.shift)||h.shift.id!==x.shiftId||!x.scope.authorizedAccounts.includes(h.shift.account)||!time(h.shift.start)||!time(h.shift.end)||h.shift.start>h.shift.cutoff||h.shift.cutoff!==x.asOf||h.shift.end!==x.nextShiftAt||h.shift.start>=h.shift.end||!int(h.deadlineMinutes,1,1440)||!coverage(h.coverage)||!arr(h.events,48))return {error:"incident_transfer_unbound",action:"verify_binding"};
 if(h.events.some(e=>!obj(e)||!ref(e.id)||!alias(e.transfer)||!time(e.at)||e.at<h.shift.start||!["request","ack"].includes(e.type)||(e.type==="request"&&e.at>=h.shift.end)))return {error:"conflicting_transfer_events",action:"verify_transfer_request"};
 const events=normalized(h.events,["transfer","type","at"]);
 if(!events)return {error:"conflicting_transfer_events",action:"verify_transfer_request"};
 const selected=events.filter(e=>e.transfer===b.transfer&&e.at<=x.asOf);
 const requests=selected.filter(e=>e.type==="request"),acks=selected.filter(e=>e.type==="ack");
 if(requests.length>1||acks.length>1)return {error:"conflicting_transfer_events",action:"verify_transfer_request"};
 if(requests.length!==1)return {error:"handoff_request_unobserved",action:"verify_transfer_request"};
 const request=requests[0],due=request.at+h.deadlineMinutes*60,ack=acks[0];
 if(!time(due)||ack&&ack.at<request.at)return {error:"conflicting_transfer_events",action:"verify_transfer_request"};
 const state=ack?(ack.at<=due?"on_time":"late_completed"):h.coverage==="complete"?(due<x.asOf?"overdue":"pending"):"unknown";
 const row={kind:"transfer",id:b.transfer,key:b.transfer,due,state,requestedAt:request.at,acknowledgedAt:ack?.at??null,witnessIds:[request.id,...(ack?[ack.id]:[])],lateSeconds:ack?Math.max(0,ack.at-due):null};
 return {row,...(state==="unknown"?{error:"handoff_coverage_partial",action:"verify_transfer_request"}:{})};
}

function publications(x){
 const c=x.communications;
 if(!obj(c)||c.incidentId!==x.incidentId||c.cutoff!==x.asOf||!arr(c.schedule,40)||!arr(c.records,120)||!obj(c.coverage))return {error:"publication_scope_mismatch",action:"verify_binding"};
 if(c.schedule.some(s=>!obj(s)||!alias(s.id)||!alias(s.channel)||!time(s.due)||s.due<x.openedAt)||!unique(c.schedule.map(s=>key(s.id,s.channel)))||Object.keys(c.coverage).length>40||Object.entries(c.coverage).some(([k,v])=>!alias(k)||!coverage(v))||c.records.some(r=>!obj(r)||!ref(r.id)||!alias(r.commitment)||!alias(r.channel)||!alias(r.incidentId)||!time(r.at)))return {error:"publication_evidence_invalid",action:"verify_missing_receipts"};
 const records=normalized(c.records,["commitment","channel","incidentId","at"]);
 if(!records)return {error:"conflicting_publication_records",action:"verify_missing_receipts"};
 const used=new Set(),rows=[];
 for(const s of [...c.schedule].sort((a,b)=>a.due-b.due||cmp(key(a.id,a.channel),key(b.id,b.channel)))){
  const k=key(s.id,s.channel);
  const matches=records.filter(r=>r.incidentId===x.incidentId&&key(r.commitment,r.channel)===k&&x.openedAt<=r.at&&r.at<=x.asOf).sort((a,b)=>a.at-b.at||cmp(a.id,b.id));
  matches.forEach(r=>used.add(r.id));
  const first=matches[0],complete=c.coverage[s.channel]==="complete";
  const state=first&&first.at<=s.due?"on_time":!complete?"unknown":first?"late_completed":s.due<x.asOf?"overdue":"pending";
  const displayId=c.schedule.filter(z=>z.id===s.id).length===1?s.id:k;
  rows.push({kind:"publication",id:displayId,key:k,commitment:s.id,channel:s.channel,due:s.due,state,
   firstObservedPublicationAt:first?.at??null,publicationObserved:!!first,
   lateSeconds:state==="late_completed"?first.at-s.due:state==="on_time"?0:null,witnessIds:first?[first.id]:[]});
 }
 return {rows,unusedPublicationRecords:records.length-used.size};
}

function delivery(x,rows){
 const required=x.deliveryRequired??[];
 if(!required.length)return {confirmed:[],missing:[]};
 const d=x.delivery;
 if(!obj(d)||d.through!==x.asOf||!x.scope.authorizedAccounts.includes(d.account)||![d.triggerCoverage,d.attemptCoverage,d.receiptCoverage].every(coverage)||
  !arr(d.triggers,8)||!arr(d.attempts,32)||!arr(d.receipts,48)||!arr(x.deliveryBindings,32)||
  d.triggers.some(t=>!obj(t)||!alias(t.id)||!alias(t.policy)||!time(t.at)||t.at>x.asOf||!arr(t.destinations,4)||!t.destinations.length||!t.destinations.every(alias)||!unique(t.destinations))||
  d.attempts.some(a=>!obj(a)||!alias(a.id)||!alias(a.trigger)||!alias(a.destination)||!time(a.at)||a.at>x.asOf)||
  d.receipts.some(r=>!obj(r)||!alias(r.id)||!alias(r.attempt)||!alias(r.destination)||!time(r.at)||r.at>x.asOf))return {confirmed:[],missing:required};
 const triggers=normalized(d.triggers.map(t=>({...t,destinations:[...t.destinations].sort(cmp)})),["policy","at","destinations"]);
 const attempts=normalized(d.attempts,["trigger","destination","at"]),receipts=normalized(d.receipts,["attempt","destination","at"]);
 if(!triggers||!attempts||!receipts)return {confirmed:[],missing:required};
 const bindings=x.deliveryBindings;
 if(bindings.some(b=>!obj(b)||b.incidentId!==x.incidentId||![b.commitment,b.channel,b.policy,b.trigger,b.destination].every(alias))||
   !unique(bindings.map(b=>key(b.commitment,b.channel)))||!unique(bindings.map(b=>b.policy+"/"+b.trigger+"/"+b.destination)))return {confirmed:[],missing:required};
 const confirmed=[],missing=[],used=new Set();
 for(const k of [...required].sort(cmp)){
   const matches=rows.filter(r=>k.includes("/")?r.key===k:r.commitment===k);
   const row=matches.length===1?matches[0]:null;
   const b=row&&bindings.find(b=>key(b.commitment,b.channel)===row.key);
   if(!b||used.has(row.key)){missing.push(k);continue;}
   used.add(row.key);
   const t=triggers.find(t=>t.id===b.trigger&&t.policy===b.policy&&t.at>=x.openedAt&&t.destinations.includes(b.destination));
   const hits=t?attempts.filter(a=>a.trigger===t.id&&a.destination===b.destination&&a.at>=t.at)
     .flatMap(a=>receipts.filter(r=>r.attempt===a.id&&r.destination===a.destination&&a.at<=r.at).map(r=>({a,r})))
     .sort((a,b)=>a.r.at-b.r.at||cmp(a.r.id,b.r.id)||cmp(a.a.id,b.a.id)):[];
   if(!hits.length){missing.push(k);continue;}
   const {a,r}=hits[0];
   confirmed.push({key:row.key,trigger:t.id,attempt:a.id,receipt:r.id,destination:b.destination,observedReceiptAt:r.at,
    witnessIds:[t.id,a.id,r.id],state:"received"});
 }
 return {confirmed,missing};
}

function verdict(state,reason,action,metrics={},obligations=[],confirmedDeliveries=[],gaps=[]){
 return {version:1,candidate:"OPS-10",state,reason,action,metrics,obligations,confirmedDeliveries,gaps,causality:"not_established",
  limitations:["A publication is not destination delivery; a receipt is not human ACK or acceptance.","Due-now is pending, not overdue; all times use the documented cutoff.","No paging, publication, assignment, escalation or incident action is executed."]};
}

function analyzeHandoff(x){
 if(!obj(x)||!obj(x.scope))return verdict("invalid","missing_scope",null);
 if(!validCore(x))return verdict("invalid","invalid_config",null);
 const failureCodes=["access_denied","rate_limited","timeout","unavailable","pagination_incomplete","scope_mismatch","invalid_observation","invalid_response","upstream_failed","read_limit","response_too_large","not_configured","not_found","evidence_stale","invalid_config","partial"];
 const required=["handoff","publications",...((x.deliveryRequired??[]).length?["delivery"]:[])];
 const tr=x.sourceStatus.handoff==="complete"?transfer(x):{};
 const pub=x.sourceStatus.publications==="complete"?publications(x):{};
 const rows=[...(tr.row?[tr.row]:[]),...(pub.rows??[])].sort(order);
 const unknown=(reason,action,metrics={},confirmed=[],gaps=[])=>verdict("inconclusive",reason,action,metrics,rows,confirmed,gaps);
 for(const source of required)if(x.sourceStatus[source]!=="complete")return unknown("required_source_"+(failureCodes.includes(x.sourceStatus[source])?x.sourceStatus[source]:"unavailable"),"verify_required_source",{},[],[source]);
 if(tr.error)return unknown(tr.error,tr.action);
 if(!x.scheduleComplete)return unknown("schedule_coverage_incomplete","verify_obligation_schedule");
 if(pub.error)return unknown(pub.error,pub.action);
 const unknownRows=rows.filter(r=>r.state==="unknown");
 if(unknownRows.length){
   const first=unknownRows[0];
   return unknown(first.kind==="transfer"?"handoff_coverage_partial":first.publicationObserved?"publication_timeliness_unknown":"publication_coverage_partial",first.kind==="transfer"?"verify_transfer_request":"verify_missing_receipts",first.publicationObserved?{publicationObserved:true}:{},[],unknownRows.map(r=>r.key));
 }
 const d=delivery(x,pub.rows);
 if(d.missing.length)return unknown("required_delivery_unconfirmed","verify_destination_receipt",{},d.confirmed,d.missing);
 const open=rows.filter(r=>r.state==="pending"||r.state==="overdue"),due=open.filter(r=>r.due<=x.asOf),
   upcoming=open.filter(r=>x.asOf<r.due&&r.due<=x.nextShiftAt),beyond=open.filter(r=>r.due>x.nextShiftAt);
 const metrics={openDueCount:due.length,overdueCount:due.filter(r=>r.due<x.asOf).length,upcomingWithinShiftCount:upcoming.length,
  lateCompletedCount:rows.filter(r=>r.state==="late_completed").length,confirmedDeliveryCount:d.confirmed.length,
  beyondShiftCount:beyond.length,unusedPublicationRecords:pub.unusedPublicationRecords,unknownDueCount:0};
 const first=due[0]??upcoming[0];
 if(first){metrics.first=first.id;metrics.firstKey=first.key;metrics.firstKind=first.kind;}
 if(due.length)return verdict("supported","confirmed_open_obligations",first.kind==="transfer"?"verify_transfer_first":"verify_publication_first",metrics,rows,d.confirmed);
 if(upcoming.length)return verdict("supported","future_obligation_remaining","prepare_next_commitment",metrics,rows,d.confirmed);
 return verdict("supported","no_open_documented_obligation","review_handoff",metrics,rows,d.confirmed);
}

export { analyzeHandoff, validCore, transfer, publications, delivery, normalized };
