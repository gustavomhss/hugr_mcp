// Opt-in revenue decisions. Pure deterministic projection over validated, bounded host evidence.
function result(state,reason,action=null,extra={}) {return {state,reason,action,...extra}}

function gap(reason,extra={}) {return result("inconclusive",reason,null,extra)}

function unique(a){return new Set(a).size===a.length}

function sum(a){const s=a.reduce((n,x)=>n+x,0);if(!Number.isSafeInteger(s))throw Error("unsafe_sum");return s}

function time(x){return Number.isSafeInteger(x)&&x>=0&&x<=4102444799}

function money(x){return Number.isSafeInteger(x)&&x>=0&&x<=1e12}

function count(x){return Number.isSafeInteger(x)&&x>=0}

function admission(i){
 const s=i?.scope;if(!s)return result("invalid","missing_scope");
 if(!time(s.start)||!time(s.end)||s.start>=s.end)return result("invalid","invalid_window");
 if(!time(s.observedAt)||s.observedAt<s.end||typeof s.live!=="boolean"||!["production","prod","test","sandbox"].includes(s.environment)||s.live!==["production","prod"].includes(s.environment)||typeof s.currency!=="string"||!/^[a-z]{3}$/.test(s.currency)||s.selection!=="accountWide")return result("invalid","scope_mismatch");
 if(i.requiredSource){
  const reason=i.requiredSource.status;
  if(!["access_denied","not_configured","rate_limited","timeout","stale_data","conflicting_evidence","read_limit","upstream_failed","scope_mismatch","missing_required","incomplete_pagination","duplicate_identity","response_too_large","unsupported_api_version","invalid_response"].includes(reason))return gap("invalid_response");
  if(reason==="stale_data"&&i.requiredSource.usedAt!==undefined&&!(i.requiredSource.usedAt-i.requiredSource.collectedThrough>i.requiredSource.maxAgeSeconds))return gap("conflicting_evidence");
  return gap(reason);
 }
}

function rev10(i){
 if(!i.disputesComplete)return gap("incomplete_pagination");
 const known=new Set(["needs_response","under_review","won","lost","prevented","warning_needs_response","warning_under_review","warning_closed"]);
 if(i.disputes.length>15||i.charges.length>8)return gap("read_limit");
 if(!unique(i.disputes.map(d=>d.id))||!unique(i.charges.map(c=>c.id)))return gap("duplicate_identity");
 if(i.disputes.some(d=>!known.has(d.status)))return gap("unsupported_dispute_status");
 if(i.disputes.some(d=>!time(d.created)||d.created<i.scope.start||d.created>=i.scope.end||d.currency!==i.scope.currency||!money(d.amountMinor)||!d.amountMinor))return gap("scope_mismatch");
 const formal=i.disputes.filter(d=>["needs_response","under_review"].includes(d.status));
 const excluded={inquiries:i.disputes.filter(d=>d.status.startsWith("warning_")).length,prevented:i.disputes.filter(d=>d.status==="prevented").length};
 if(!formal.length)return result("not_observed","no_open_dispute","monitor_no_open_dispute",{metrics:excluded,rows:[],priority:[]});
 const rr=[];if(!unique(i.charges.flatMap(c=>c.refunds.map(r=>r.id))))return gap("duplicate_identity");
 for(const d of formal){
  const c=i.charges.find(c=>c.id===d.charge);if(!c)return gap("missing_required");if(c.method!=="card")return gap("unsupported_payment_method");if(!c.refundsComplete)return gap("incomplete_pagination");if(c.refunds.length>32)return gap("read_limit");
  if(c.status!=="succeeded"||!c.captured||!money(c.capturedMinor)||c.capturedMinor===0||!time(c.created)||c.created>d.created)return gap("conflicting_evidence");
  if(c.refunds.some(r=>r.charge!==c.id||r.currency!==c.currency||!time(r.created)||r.created<c.created||r.created>i.scope.observedAt||!money(r.amountMinor)))return gap("scope_mismatch");
  const by=s=>sum(c.refunds.filter(r=>r.state===s).map(r=>r.amountMinor));if(c.refunds.some(r=>!["confirmed","pending","requires_action","failed","canceled"].includes(r.state)))return gap("missing_required");
  const [S,P,A]=["confirmed","pending","requires_action"].map(by),F=c.refunds.filter(r=>r.state==="failed"&&r.failureReason==="charge_for_pending_refund_disputed").map(r=>r.id);
  if(S+P+A>c.capturedMinor)return gap("conflicting_evidence");
  const response=d.status==="needs_response";if(response&&(!time(d.dueBy)||typeof d.pastDue!=="boolean"||typeof d.hasEvidence!=="boolean"||!count(d.submissionCount)))return gap("missing_required");
  if(response&&(d.pastDue&&d.submissionCount===0||d.dueBy>0&&d.dueBy<d.created))return gap("conflicting_evidence");
  let act,reason;const hasPending=P+A>0||F.length>0;const lane=!response?2:d.dueBy===0?1:0;
  if(!response){act="monitor_under_review";reason="already_under_review"}
  else if(d.dueBy===0){act="review_no_response_allowed";reason="response_not_allowed"}
  else if(d.dueBy<=i.scope.observedAt){act="verify_deadline_status";reason="deadline_needs_verification"}
  else if(d.pastDue){act="verify_late_submission";reason="late_submission_reported"}
  else if(hasPending&&S){act="review_mixed_refund_records";reason="mixed_refund_records"}
  else if(hasPending){act="reconcile_refund_dispute_state";reason="refund_state_needs_reconciliation"}
  else if(S){act="prepare_refund_record";reason="refund_records_available"}
  else{act="standard_dispute_queue";reason="no_relevant_refund_record"}
  rr.push({id:d.id,charge:c.id,lane,dueBy:d.dueBy??null,amount:d.amountMinor,act,reason,m:{captureMinor:c.capturedMinor,captureCurrency:c.currency,refundSucceededMinor:S,refundPendingMinor:P,refundRequiresActionMinor:A,failedRefundMinor:by("failed"),canceledRefundMinor:by("canceled"),disputeOpenMinor:d.amountMinor,disputeCurrency:d.currency,dueBy:d.dueBy??null,secondsUntilDeadline:lane===0?d.dueBy-i.scope.observedAt:null,evidenceReported:d.hasEvidence??null,submissionCount:d.submissionCount??null,currencyBasisMismatch:c.currency!==d.currency,amountExceedsCapture:c.currency===d.currency?d.amountMinor>c.capturedMinor:null,refundFailedBecauseDisputedIds:F,refundRows:c.refunds.map(r=>({id:r.id,state:r.state,amountMinor:r.amountMinor,created:r.created}))}});
 }
 const rank=["verify_deadline_status","verify_late_submission","review_mixed_refund_records","reconcile_refund_dispute_state","prepare_refund_record","standard_dispute_queue","review_no_response_allowed","monitor_under_review"];
 rr.sort((a,b)=>a.lane-b.lane||(a.lane===0?a.dueBy-b.dueBy:0)||rank.indexOf(a.act)-rank.indexOf(b.act)||b.amount-a.amount||a.id.localeCompare(b.id));
 const t=rr[0],obs=rr.some(x=>x.act!=="standard_dispute_queue");
 return result(obs?"observed":"not_observed",obs&&t.act==="standard_dispute_queue"?"highest_priority_standard_dispute":t.reason,t.act,{priority:rr.filter(x=>x.lane===0).map(x=>x.id),metrics:{...t.m,...excluded,disputes:rr.length,uniqueCharges:new Set(formal.map(d=>d.charge)).size},rows:rr.map(x=>({dispute:x.id,charge:x.charge,action:x.act,reason:x.reason,...x.m}))});
}

function rev01(i){
 if(!i.networkComplete)return gap("incomplete_pagination");
 const p=i.policy;if(!p||!count(p.minimumAttemptsPerBrand)||p.minimumAttemptsPerBrand<1||!count(p.minimumKnownCoverageBps)||p.minimumKnownCoverageBps>10000||!count(p.thresholdBps)||p.thresholdBps>10000||!count(p.minimumRecentExcess)||!count(p.maturitySeconds))return result("invalid","invalid_policy");
 if(!unique(i.groups.map(g=>g.brand))||i.groups.some(g=>![g.baseline,g.recent].every(v=>count(v.attempts)&&count(v.declines)&&v.declines<=v.attempts)))return gap("conflicting_evidence");
 if(!count(i.unknownByWindow?.baseline)||!count(i.unknownByWindow?.recent))return gap("missing_required");
 if(i.recentStart!==i.scope.start||i.baselineStart!==i.scope.start-(i.scope.end-i.scope.start)||i.duration!==i.scope.end-i.scope.start)return gap("scope_mismatch");
 const B=sum(i.groups.map(g=>g.baseline.attempts)),R=sum(i.groups.map(g=>g.recent.attempts));if(!B||!R)return gap("no_data");
 if(B+R+i.unknownByWindow.baseline+i.unknownByWindow.recent+sum(Object.values(i.excludedNonCardByWindow??{}))>500)return gap("read_limit");
 if(B*10000<(B+i.unknownByWindow.baseline)*p.minimumKnownCoverageBps||R*10000<(R+i.unknownByWindow.recent)*p.minimumKnownCoverageBps)return gap("insufficient_known_coverage");
 if(i.groups.some(g=>g.baseline.attempts<p.minimumAttemptsPerBrand||g.recent.attempts<p.minimumAttemptsPerBrand))return gap("non_comparable_brand_mix");
 const baselineRate=sum(i.groups.map(g=>g.baseline.declines))/B,recentRate=sum(i.groups.map(g=>g.recent.declines))/R,adjusted=i.groups.reduce((n,g)=>n+g.baseline.attempts*g.recent.declines/g.recent.attempts,0)/B;
 const ex=Object.fromEntries(i.groups.map(g=>[g.brand,g.recent.declines-g.recent.attempts*g.baseline.declines/g.baseline.attempts]));
 const flagged=i.groups.filter(g=>(g.recent.declines*g.baseline.attempts-g.baseline.declines*g.recent.attempts)*10000>=p.thresholdBps*g.recent.attempts*g.baseline.attempts&&(g.recent.declines*g.baseline.attempts-g.recent.attempts*g.baseline.declines)>=p.minimumRecentExcess*g.baseline.attempts).map(g=>g.brand).sort();
 const metrics={baselineRate,recentRate,recentAtBaselineWeights:adjusted,deltaPercentagePoints:100*(adjusted-baselineRate),flaggedBrands:flagged,excessRecentByBrand:ex,knownCoverageByWindow:{baseline:B/(B+i.unknownByWindow.baseline),recent:R/(R+i.unknownByWindow.recent)},excludedNonCardByWindow:i.excludedNonCardByWindow??{},unknownByWindow:i.unknownByWindow};
 const rows=i.groups.map(g=>({...g,flagged:flagged.includes(g.brand),excessRecent:ex[g.brand]}));
 if(!flagged.length)return result("not_observed","no_within_brand_signal","monitor_no_flagged_brand",{metrics,rows,queue:null});
 const partial=reason=>gap(reason,{metrics,rows,screenAction:"review_network_brand",queue:null});
 if(i.scope.observedAt<i.scope.end+p.maturitySeconds)return partial("insufficient_followup");
 const q=i.recovery;if(!q||!q.complete)return partial(q?.failure??"missing_recovery_population");
 if(q.intents.length>15||q.intents.reduce((n,pi)=>n+pi.attempts.length,0)>64)return partial("read_limit");
 if(!unique(q.flaggedDeclines.map(x=>x.charge))||!unique(q.intents.map(x=>x.id))||!unique(q.intents.flatMap(pi=>pi.attempts.map(a=>a.id))))return partial("duplicate_identity");
 if(q.flaggedDeclines.some(x=>!flagged.includes(x.brand)||!time(x.created)||x.created<i.scope.start||x.created>=i.scope.end||!x.intent)||flagged.some(b=>q.flaggedDeclines.filter(x=>x.brand===b).length!==i.groups.find(g=>g.brand===b).recent.declines))return partial("missing_recovery_population");
 const ids=new Set(q.flaggedDeclines.map(x=>x.intent));if(ids.size!==q.intents.length||q.intents.some(pi=>!ids.has(pi.id)||!pi.complete))return partial("missing_recovery_population");
 const recovered=[],failed=[],queueRows=[];
 for(const pi of q.intents){
  if(pi.currency!==i.scope.currency||!time(pi.created)||pi.attempts.some(a=>a.currency!==i.scope.currency||a.intent!==pi.id||!time(a.created)||a.created<pi.created||a.created>i.scope.observedAt))return partial("scope_mismatch");
  const declines=q.flaggedDeclines.filter(x=>x.intent===pi.id);if(!declines.length||declines.some(d=>!pi.attempts.some(a=>a.id===d.charge&&a.created===d.created&&a.status==="failed")))return partial("missing_recovery_population");
  const brands=[...new Set(declines.map(d=>d.brand))];if(brands.length!==1)return partial("ambiguous_brand_attribution");
  const L=Math.max(...declines.map(d=>d.created)),success=pi.attempts.filter(a=>a.status==="succeeded"),latest=pi.attempts.find(a=>a.id===pi.latestCharge);
  if(success.some(s=>s.created===L))return partial("clock_conflict");
  if(!latest||latest.created!==Math.max(...pi.attempts.map(x=>x.created))||pi.attempts.some(a=>!["failed","succeeded"].includes(a.status)))return partial("unresolved_attempts");
  if(pi.attempts.some(a=>a.created===latest.created&&a.status!==latest.status))return partial("clock_conflict");
  let outcome;
  if(pi.status==="succeeded"&&success.length===1&&latest.status==="succeeded"&&latest.created>L){recovered.push(pi.id);outcome="recovered"}
  else if(["requires_payment_method","canceled"].includes(pi.status)&&latest.status==="failed"&&!success.length){failed.push(pi.id);outcome="failed_only"}
  else return partial("unresolved_attempts");
  queueRows.push({intent:pi.id,brand:brands[0],flaggedChargeAliases:declines.map(d=>d.charge).sort(),lastDecline:L,successAfter:outcome==="recovered"?latest.created:null,ageSeconds:i.scope.observedAt-L,outcome});
 }
 const byBrand=flagged.map(brand=>({brand,failedOnly:queueRows.filter(x=>x.brand===brand&&x.outcome==="failed_only").length,excessRecent:ex[brand]})).sort((a,b)=>b.failedOnly-a.failedOnly||b.excessRecent-a.excessRecent||a.brand.localeCompare(b.brand));
 const priority=queueRows.filter(x=>x.outcome==="failed_only").sort((a,b)=>byBrand.findIndex(x=>x.brand===a.brand)-byBrand.findIndex(x=>x.brand===b.brand)||a.intent.localeCompare(b.intent)).map(x=>x.intent);
 return result("observed",failed.length?"unrecovered_flagged_intent":"all_flagged_recovered",failed.length?"review_unrecovered":"monitor_network",{metrics,rows,queue:{unit:"payment_intent",cutoff:i.scope.observedAt,maturitySeconds:p.maturitySeconds,selectedIntents:ids.size,recovered:recovered.length,failedOnly:failed.length,unresolved:0,priority,byBrand,rows:queueRows.sort((a,b)=>a.intent.localeCompare(b.intent))}});
}

function decimalInt(s){return typeof s==="string"&&/^\d+(\.0{1,12})?$/.test(s)&&Number.isSafeInteger(Number(s))?BigInt(s.split(".")[0]):null}

function rev06(i){
 if(!i.invoicesComplete)return gap("incomplete_pagination");if(!i.subscriptionsComplete||!i.mappingComplete)return gap("missing_required");
 if(!i.manifest.length)return gap("no_eligible");if(i.manifest.length>4||i.lines.length>96)return gap("read_limit");
 if(!unique(i.manifest.map(m=>m.customer))||!unique(i.manifest.map(m=>m.subscription))||!unique(i.lines.map(l=>l.id))||!unique(i.activeSubs.map(s=>s.subscription))||!unique(i.entitlements.map(e=>e.customer)))return gap("duplicate_identity");
 const rows=[],price=i.targetPriceTerms;
 for(const m of i.manifest){
  if(!time(m.changeAt)||!time(m.targetPeriodStart)||!time(m.targetPeriodEnd)||m.targetPeriodStart<m.changeAt||m.targetPeriodStart>=m.targetPeriodEnd||!time(m.expectedInvoiceFinalizedBy)||!time(m.expectedEntitlementAt)||!money(m.unitMinor)||!count(m.quantity)||m.quantity<1||m.quantity>1000)return result("invalid","invalid_manifest");
  const active=i.activeSubs.filter(s=>s.customer===m.customer&&s.price===m.targetPrice&&s.product===i.priceProduct&&s.status==="active");
  if(active.length!==1||active[0].subscription!==m.subscription||active[0].item!==m.item)return gap("scope_mismatch");
  if(i.scope.observedAt<m.expectedInvoiceFinalizedBy)return gap("eligibility_not_due");
  const regular=i.lines.filter(l=>l.subscription===m.subscription&&l.item===m.item&&l.type!=="adjustment");
  if(regular.some(l=>!time(l.periodStart)||!time(l.periodEnd)))return gap("missing_required");
  if(regular.some(l=>l.periodStart>l.periodEnd||!time(l.at)||l.at>i.scope.observedAt))return gap("conflicting_evidence");
  const candidates=regular.filter(l=>l.periodStart<=m.targetPeriodEnd&&l.periodEnd>=m.targetPeriodStart);
  if(!candidates.length)return gap("no_regular_line");
  if(candidates.length!==1||candidates[0].type!=="regular"||candidates[0].periodStart!==m.targetPeriodStart||candidates[0].periodEnd!==m.targetPeriodEnd||candidates[0].at<m.changeAt)return gap("ambiguous_first_regular");
  const l=candidates[0];if(!price||l.price==null||l.quantityDecimal==null||l.unitAmountDecimal==null||price.unitAmountDecimal==null||price.unitAmountMinor==null)return gap("missing_required");
  if(price.id!==m.targetPrice||price.currency!==i.scope.currency)return gap("scope_mismatch");
  if(price.type!=="recurring"||price.billingScheme!=="per_unit"||price.usageType!=="licensed"||price.transformQuantity!==null||price.customUnitAmount!==null)return gap("unsupported_price_model");
  const qty=decimalInt(l.quantityDecimal),unit=decimalInt(l.unitAmountDecimal),targetUnit=decimalInt(price.unitAmountDecimal);
  if(qty===null||unit===null||targetUnit===null||!money(price.unitAmountMinor))return gap("unsupported_price_model");
  if(!Number.isSafeInteger(l.subtotalMinor)||targetUnit!==BigInt(price.unitAmountMinor)||qty*unit!==BigInt(l.subtotalMinor))return gap("conflicting_evidence");
  const expectedMinor=m.unitMinor*m.quantity,observedSubtotalMinor=l.subtotalMinor,differenceMinor=observedSubtotalMinor-expectedMinor,priceMatch=l.price===m.targetPrice,quantityMatch=qty===BigInt(m.quantity),unitMatch=unit===BigInt(m.unitMinor),targetUnitMatch=targetUnit===BigInt(m.unitMinor);
  if(i.scope.observedAt<m.expectedEntitlementAt)return gap("eligibility_not_due");
  if(!i.entitlementsComplete)return gap(i.collectionError||"incomplete_pagination");
  const entitlement=i.entitlements.find(e=>e.customer===m.customer);if(!entitlement||!unique(entitlement.features))return gap("missing_required");
  const mapping=i.attachedFeatures.includes(m.feature),has=entitlement.features.includes(m.feature);
  const billing=!priceMatch||differenceMinor!==0||!quantityMatch||!unitMatch||!targetUnitMatch,E=!mapping||!has;
  const metrics={expectedMinor,observedSubtotalMinor,differenceMinor,priceMatch,quantityMatch,unitMatch,targetUnitMatch,productFeatureMappingState:mapping?"attached":"mapping_missing",entitlementState:has?"present":"confirmed_absent",applicationAccess:null};
  const action=billing&&E?"review_billing_and_entitlement":billing?"review_billing":E?"review_entitlement":"verify_outside_stripe";
  const reason=billing&&E?"both_mismatch":billing?"billing_mismatch_only":E?mapping?"entitlement_mismatch_only":"product_feature_mapping_mismatch_only":"no_stripe_mismatch";
  rows.push({customer:m.customer,subscription:m.subscription,item:m.item,line:l.id,finalizedAt:l.at,targetPeriodStart:m.targetPeriodStart,targetPeriodEnd:m.targetPeriodEnd,expectedInvoiceFinalizedBy:m.expectedInvoiceFinalizedBy,expectedEntitlementAt:m.expectedEntitlementAt,entitlementObservedAt:i.scope.observedAt,action,reason,...metrics});
 }
 const priority=["review_billing_and_entitlement","review_billing","review_entitlement","verify_outside_stripe"];
 rows.sort((a,b)=>priority.indexOf(a.action)-priority.indexOf(b.action)||Math.abs(b.differenceMinor)-Math.abs(a.differenceMinor)||a.customer.localeCompare(b.customer));
 const top=rows[0];return result(top.action==="verify_outside_stripe"?"not_observed":"observed",top.reason,top.action,{metrics:{...top},rows});
}

function rev04(i){
 if(!i.disputesComplete)return gap("incomplete_pagination");if(i.disputes.length>15)return gap("read_limit");if(!unique(i.disputes.map(d=>d.id)))return gap("duplicate_identity");
 const p=i.policy;if(!p||!count(p.leadSeconds)||!count(p.minimumDecidedPerGroup)||p.minimumDecidedPerGroup<1||!count(p.concentrationGapBps)||p.concentrationGapBps>10000||!money(p.minLostMinor))return result("invalid","invalid_policy");
 const excludedInquiry=i.disputes.filter(d=>["warning_closed","warning_needs_response","warning_under_review"].includes(d.result)).length,excludedPrevented=i.disputes.filter(d=>d.result==="prevented").length;
 const formal=i.disputes.filter(d=>d.result!=="prevented"&&!["warning_closed","warning_needs_response","warning_under_review"].includes(d.result));if(!formal.length)return gap("no_data");
 if(formal.some(d=>!d.warningsComplete))return gap("incomplete_pagination");if(formal.some(d=>d.warnings.length>32))return gap("read_limit");
 if(formal.some(d=>!unique(d.warnings.map(w=>w.id))))return gap("duplicate_identity");
 if(formal.some(d=>!time(d.opened)||d.opened<i.scope.start||d.opened>=i.scope.end||!money(d.amountMinor)||!d.amountMinor||d.warnings.some(w=>w.charge!==d.charge||!time(w.created)||w.created>i.scope.observedAt)))return gap("scope_mismatch");
 if(formal.some(d=>!["won","lost"].includes(d.result)))return gap("undecided_cohort");
 const warnings=new Map();for(const d of formal)for(const w of d.warnings){const prior=warnings.get(w.id);if(prior&&(prior.charge!==w.charge||prior.created!==w.created))return gap("conflicting_evidence");warnings.set(w.id,w)}
 const rows=formal.map(d=>{const leads=d.warnings.map(w=>d.opened-w.created);const prior=leads.filter(x=>x>0);const best=prior.length?Math.max(...prior):null;return{dispute:d.id,charge:d.charge,opened:d.opened,firstPrior:best===null?null:d.opened-best,leadSeconds:best,warningCategory:best!==null?best>=p.leadSeconds?"sufficient":"insufficient_lead":leads.includes(0)?"simultaneous":leads.length?"after":"none",result:d.result,amountMinor:d.amountMinor,warningIds:d.warnings.map(w=>w.id).sort()}});
 const W=rows.filter(d=>d.warningCategory==="sufficient"),N=rows.filter(d=>d.warningCategory!=="sufficient");
 const lw=sum(W.filter(d=>d.result==="lost").map(d=>d.amountMinor)),ln=sum(N.filter(d=>d.result==="lost").map(d=>d.amountMinor)),L=lw+ln,vw=sum(W.map(d=>d.amountMinor)),vn=sum(N.map(d=>d.amountMinor));
 const cnt=W.length/rows.length,loss=L?lw/L:null,gapBps=L?10000*(loss-cnt):null;
 const over=L>0&&L>=p.minLostMinor&&lw>=p.minLostMinor&&(BigInt(lw)*BigInt(rows.length)-BigInt(W.length)*BigInt(L))*10000n>=BigInt(p.concentrationGapBps)*BigInt(L)*BigInt(rows.length),leader=lw===ln?"tie":lw>ln?"warning":"other";
 const extra={metrics:{nW:W.length,nN:N.length,lostWarningMinor:lw,lostOtherMinor:ln,decidedWarningMinor:vw,decidedOtherMinor:vn,lossRateWarningValue:vw?lw/vw:null,lossRateOtherValue:vn?ln/vn:null,shareOfDisputesWithLead:cnt,shareOfLostValueWithLead:loss,gapBps,absoluteLeader:leader,overrepresented:over,excludedPrevented,excludedInquiry},rows};
 if(!L)return result("not_observed","no_observed_loss","monitor_no_loss",extra);
 if(W.length<p.minimumDecidedPerGroup||N.length<p.minimumDecidedPerGroup)return gap("insufficient_group_population",extra);
 if(L<p.minLostMinor)return result("not_observed","low_materiality","monitor_low_materiality",extra);
 if(over&&leader==="warning")return result("observed","warning_lost_value_concentrated","review_warning_workflow",extra);
 if(over)return result("observed","warning_overrepresented_other_or_equal_value","review_both_segments",extra);
 return result("not_observed","warning_lost_value_not_concentrated",leader==="warning"?"review_warning_value":leader==="other"?"review_other_segment":"review_both_segments",extra);
}

export function decide(candidate,input){
 try{const admitted=admission(input);if(admitted)return admitted;
 const analyzers={"REV-10":rev10,"REV-01":rev01,"REV-06":rev06,"REV-04":rev04};
 return Object.hasOwn(analyzers,candidate)?analyzers[candidate](input):result("invalid","unknown_candidate");
 }catch{return gap("invalid_response")}
}
