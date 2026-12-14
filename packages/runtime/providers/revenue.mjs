// Opt-in revenue Smart Queries: reuse the existing transport, observation
// envelope and MCP registry. No changes to the six stable investigation contracts.
import { createHash } from "node:crypto";
import { z } from "zod";
import { defineObservationTool } from "../src/observation-tool.ts";
import { errorResult } from "../src/registry.ts";
import { canonical } from "./history.mjs";
import { prepareConnection, CollectionFailure } from "./transport.mjs";
import { collectRevenue, failureCode } from "./revenue-collector.mjs";
import { decide } from "./revenue-decisions.mjs";

export const revenueApiVersion="2026-09-30.endive";
export const revenueNames=Object.freeze({
  "REV-10":"investigate_dispute_refund_review",
  "REV-01":"investigate_card_decline_recovery",
  "REV-06":"investigate_billing_entitlement_migration",
  "REV-04":"investigate_warning_loss_concentration",
});
const profile={
  "REV-10":{question:"Which selected open card disputes need attention first by actual response deadline and linked refund evidence?",sources:["stripe/account","stripe/disputes","stripe/charges","stripe/refunds"],limits:["Creation cohort only, not the account-wide open dispute queue.","A refund record is not proof of customer credit or sufficient defense. No acceptance, challenge or refund is executed."],alternatives:["A refund may not address the customer's allegation; verify it against the dispute.","Check provider status and evidence delivery, not only the last reported deadline."]},
  "REV-01":{question:"Which card brands have a deterioration signal after holding the previous mix fixed, and which flagged PaymentIntents remain unrecovered?",sources:["stripe/account","stripe/charges","stripe/payment_intents"],limits:["Only recorded card network decisions; not conversion, revenue, or settlement.","Current intent and charge states are not historical status at a fixed follow-up horizon."],alternatives:["A changed mix may explain the aggregate rate without a within-brand signal.","Authentication and infrastructure require separate evidence; a recovered intent need not be captured."]},
  "REV-06":{question:"For the approved fixed-price migration cohort, should billing or Stripe entitlement configuration be reviewed?",sources:["stripe/account","stripe/prices","stripe/product_features","stripe/subscriptions","stripe/invoices","stripe/invoice_lines","stripe/active_entitlements"],limits:["Independent host manifest required; fixed integer unit pricing only.","Stripe entitlements are customer-scoped and do not establish actual application access or payment."],alternatives:["Older service periods or prorations must not be treated as the expected regular line.","Another product can grant the feature; verify application access separately."]},
  "REV-04":{question:"Do early warnings with sufficient lead concentrate observed decided dispute losses, or is another segment the larger absolute value?",sources:["stripe/account","stripe/disputes","stripe/early_fraud_warnings"],limits:["Formal decided disputes in the selected creation cohort only.","Warning association is not prevention, efficacy, net cash loss, or recoverable revenue."],alternatives:["High loss share can reflect larger disputes rather than a process failure.","A warning may have been reviewed correctly; review logs are separate evidence."]},
};
const obj=z.strictObject;
const timestamp=z.int().min(0).max(4102444799);
const alias=z.string().regex(/^[A-Za-z][A-Za-z0-9_.-]{0,63}$/);
const native=prefix=>z.string().regex(new RegExp("^"+prefix+"_[A-Za-z0-9_]{1,120}$"));
const amount=z.int().min(0).max(1e12);
const currency=z.string().regex(/^[a-z]{3}$/);
const policy01=obj({
  minimumAttemptsPerBrand:z.int().min(1).max(250).default(20),
  minimumKnownCoverageBps:z.int().min(1).max(10000).default(9000),
  thresholdBps:z.int().min(1).max(10000).default(500),
  minimumRecentExcess:z.int().min(1).max(500).default(1),
  maturitySeconds:z.int().min(1).max(86400).default(300),
});
const policy04=obj({
  leadSeconds:z.int().min(1).max(31536000).default(600),
  minimumDecidedPerGroup:z.int().min(1).max(7).default(3),
  concentrationGapBps:z.int().min(1).max(10000).default(2000),
  // Currency-specific materiality must be chosen by the host.
  minLostMinor:amount.positive(),
});
const manifestRow=obj({
  customer:native("cus"),subscription:native("sub"),item:native("si"),
  targetPrice:native("price"),feature:native("feat"),
  changeAt:timestamp,targetPeriodStart:timestamp,targetPeriodEnd:timestamp,
  expectedInvoiceFinalizedBy:timestamp,expectedEntitlementAt:timestamp,
  unitMinor:amount,quantity:z.int().min(1).max(1000),
});
const base={
  version:z.literal(1),kind:z.literal("revenue"),service:alias,
  environment:z.enum(["production","prod","test","sandbox"]),accountAlias:alias,
  accountId:native("acct"),connection:obj({connectedAccount:native("acct").optional()}).default({}),
  accountWide:z.literal(true),live:z.boolean(),currency,
  start:timestamp,end:timestamp,apiVersion:z.literal(revenueApiVersion),
};
const configSchema=z.discriminatedUnion("candidate",[
  obj({...base,candidate:z.literal("REV-10")}),
  obj({...base,candidate:z.literal("REV-01"),policy:policy01.default({minimumAttemptsPerBrand:20,minimumKnownCoverageBps:9000,thresholdBps:500,minimumRecentExcess:1,maturitySeconds:300})}),
  obj({...base,candidate:z.literal("REV-06"),manifest:z.array(manifestRow).min(1).max(4)}),
  obj({...base,candidate:z.literal("REV-04"),policy:policy04}),
]);
const assertConfig=(valid)=>{if(!valid)throw new CollectionFailure("invalid_config")};
function parse(raw){
  const validated=configSchema.safeParse(raw);assertConfig(validated.success);const c=validated.data;
  assertConfig(c.start<c.end&&c.live===["production","prod"].includes(c.environment)&&(!c.connection.connectedAccount||c.connection.connectedAccount===c.accountId));
  if(c.candidate==="REV-01")assertConfig(c.start>=c.end-c.start);
  if(c.candidate==="REV-06"){
    const m=c.manifest;
    for(const field of ["customer","subscription","item"])assertConfig(new Set(m.map(x=>x[field])).size===m.length);
    assertConfig(new Set(m.map(x=>x.targetPrice)).size===1&&new Set(m.map(x=>x.feature)).size===1);
    assertConfig(m.every(x=>x.changeAt>=c.start&&x.changeAt<c.end&&x.changeAt<=x.targetPeriodStart&&x.targetPeriodStart<x.targetPeriodEnd&&x.expectedInvoiceFinalizedBy>=x.changeAt&&x.expectedEntitlementAt>=x.changeAt));
  }
  return c;
}
export function revenuePlan(raw){
  const c=parse(raw),p=profile[c.candidate];
  return {kind:"revenue",candidate:c.candidate,questions:[{name:revenueNames[c.candidate],question:p.question,sources:p.sources,missing:[]}],collection:p.sources,
    scope:{service:c.service,environment:c.environment,accountAlias:c.accountAlias,live:c.live,currency:c.currency,start:c.start,end:c.end,selection:"accountWide"},apiVersion:revenueApiVersion,maxReads:32,maxCollectionSeconds:60,providerAccess:"not_checked",limits:p.limits};
}

const scopeSchema=obj({service:alias,environment:base.environment,accountAlias:alias,live:z.boolean(),currency,start:timestamp,end:timestamp,observedAt:timestamp,selection:z.literal("accountWide")});
const decisionSchema=obj({
  state:z.enum(["observed","not_observed","inconclusive","invalid"]),
  reason:z.string().regex(/^[a-z0-9_]{1,80}$/),action:z.string().regex(/^[a-z0-9_]{1,80}$/).nullable(),
  metrics:z.record(z.string(),z.json()).optional(),rows:z.array(z.record(z.string(),z.json())).max(500).optional(),
  queue:z.record(z.string(),z.json()).nullable().optional(),priority:z.array(z.string()).max(64).optional(),
  screenAction:z.literal("review_network_brand").optional(),
});
const findings=obj({
  version:z.literal(1),candidate:z.enum(Object.keys(revenueNames)),scope:scopeSchema,
  coverage:z.enum(["complete","partial","unavailable"]),causality:z.literal("not_established"),
  sourceSha256:z.string().regex(/^[a-f0-9]{64}$/),source:z.literal("stripe"),
  apiVersion:z.literal(revenueApiVersion),answer:decisionSchema,
  evidence:obj({readCount:z.int().min(0).max(32),startedAt:timestamp,finishedAt:timestamp,accountVerified:z.boolean(),operations:z.array(obj({source:z.string(),reads:z.int().min(1).max(32)})).max(12)}),
  gaps:z.array(z.string()),limits:z.array(z.string()),alternatives:z.array(z.string()),nextStep:z.string().nullable(),
});
const next={
  verify_deadline_status:"Verify the provider deadline and response status; do not assume the dispute is lost.",
  verify_late_submission:"Check the last evidence submission and its delivery status.",
  review_no_response_allowed:"Review the dispute through the permitted channel; no response deadline is inferred.",
  review_mixed_refund_records:"Review completed and unresolved refund records against the allegation.",
  reconcile_refund_dispute_state:"Reconcile linked refund and dispute statuses; do not repeat the refund.",
  prepare_refund_record:"Review the completed refund record and its relevance to the allegation.",
  standard_dispute_queue:"Review the earliest selected response deadline and the underlying allegation.",
  monitor_under_review:"Review status changes and any outstanding refund reconciliation.",
  monitor_no_open_dispute:"No formal open disputes were observed in this creation cohort; inspect other cohorts if needed.",
  monitor_no_flagged_brand:"Monitor the measured network decisions; no brand met the configured signal threshold.",
  review_unrecovered:"Investigate the listed unrecovered PaymentIntents; no automatic retry.",
  monitor_network:"Review the network deterioration even though the selected intents recovered.",
  review_billing_and_entitlement:"Review both invoice-line and Stripe entitlement discrepancies.",
  review_billing:"Review the invoice-line or price configuration against the approved manifest.",
  review_entitlement:"Review Stripe feature mapping and customer entitlements.",
  verify_outside_stripe:"Check application access and other independent evidence; Stripe checks alone do not prove access.",
  monitor_no_loss:"No lost formal dispute value was observed in this decided cohort.",
  monitor_low_materiality:"Review the scope and materiality policy rather than treating a relative share as loss.",
  review_warning_workflow:"Audit the warning review workflow for this cohort; do not infer prevention.",
  review_other_segment:"Audit the segment with greater observed absolute lost value.",
  review_warning_value:"Review warning-linked value without claiming relative overrepresentation.",
  review_both_segments:"Review both segments, distinguishing relative concentration from absolute lost value.",
};
const operation=path=>{
  if(path==="/v1/account")return "stripe/account";
  if(path==="/v1/disputes")return "stripe/disputes";
  if(path==="/v1/charges"||path.startsWith("/v1/charges/"))return "stripe/charges";
  if(path==="/v1/refunds")return "stripe/refunds";
  if(path.startsWith("/v1/payment_intents/"))return "stripe/payment_intents";
  if(path.startsWith("/v1/prices/"))return "stripe/prices";
  if(path.startsWith("/v1/products/"))return "stripe/product_features";
  if(path==="/v1/subscriptions")return "stripe/subscriptions";
  if(path==="/v1/invoices")return "stripe/invoices";
  if(path.startsWith("/v1/invoices/"))return "stripe/invoice_lines";
  if(path==="/v1/entitlements/active_entitlements")return "stripe/active_entitlements";
  if(path==="/v1/radar/early_fraud_warnings")return "stripe/early_fraud_warnings";
  throw new CollectionFailure("invalid_response");
};
export async function investigateRevenue(raw,dependencies={}){
  const c=parse(raw),p=profile[c.candidate],name=revenueNames[c.candidate];
  const clock=()=>Math.floor((dependencies.clock??Date.now)()/1000);
  const startedAt=clock();assertConfig(Number.isSafeInteger(startedAt)&&startedAt<=4102444799&&c.end<=startedAt);
  const scope={service:c.service,environment:c.environment,accountAlias:c.accountAlias,live:c.live,currency:c.currency,start:c.start,end:c.end,observedAt:startedAt,selection:"accountWide"};
  const knownAliases=new Map();
  const pseudonym=(kind,id)=>{
    const value=kind+"_"+createHash("sha256").update(JSON.stringify([c.accountId,c.live,kind,id])).digest("hex").slice(0,24);
    const prior=knownAliases.get(value);if(prior!==undefined&&prior!==id)throw new CollectionFailure("conflicting_evidence");knownAliases.set(value,id);return value;
  };
  let readCount=0,accountVerified=false,data;const reads=new Map();
  const signal=dependencies.signal?AbortSignal.any([dependencies.signal,AbortSignal.timeout(60000)]):AbortSignal.timeout(60000);
  try{
    // Explicit opt-in version pin: do not change the API version of other diagnostics.
    const transport=prepareConnection("stripe/revenue",c.connection,{...dependencies,fetchImpl:async (url,init)=>{
      const response=await (dependencies.fetchImpl??fetch)(url,{...init,headers:{...init.headers,"Stripe-Version":revenueApiVersion}});
      const version=response.headers.get("stripe-version");
      if(version&&version!==revenueApiVersion)throw new CollectionFailure("unsupported_api_version");
      return response;
    }});
    const io=await transport(startedAt,signal);
    data=await collectRevenue(c,scope,{get:async(path,query)=>{
      if(readCount>=32)throw new CollectionFailure("read_limit");
      const label=operation(path);readCount++;reads.set(label,(reads.get(label)??0)+1);
      const response=await io.get(path,query);
      if(path==="/v1/account"&&response.body?.object==="account"&&response.body.id===c.accountId)accountVerified=true;
      return response;
    }},pseudonym);
  }catch(e){data={scope,requiredSource:{status:failureCode(e)}}}
  const finishedAt=clock();
  if(finishedAt<startedAt||finishedAt-startedAt>60||signal.aborted)data={scope,requiredSource:{status:"timeout"}};
  const sourceSha256=createHash("sha256").update(JSON.stringify(canonical(data))).digest("hex");
  let answer=decide(c.candidate,data);
  if(Buffer.byteLength(JSON.stringify(answer),"utf8")>15000)answer={state:"inconclusive",reason:"response_too_large",action:null};
  const partial=answer.state==="inconclusive"||answer.state==="invalid";
  const report={
    version:1,candidate:c.candidate,scope,coverage:partial?(accountVerified&&readCount>1?"partial":"unavailable"):"complete",causality:"not_established",sourceSha256,source:"stripe",apiVersion:revenueApiVersion,answer,
    evidence:{readCount,startedAt,finishedAt:Math.max(startedAt,finishedAt),accountVerified,operations:[...reads].map(([source,reads])=>({source,reads})).sort((a,b)=>a.source.localeCompare(b.source))},
    gaps:partial?[answer.reason]:[],limits:p.limits,alternatives:p.alternatives,nextStep:answer.action?next[answer.action]??null:null,
  };
  // The observation envelope still has the existing 20,000-byte hard cap.
  // Do not publish a partial ranked list by silently truncating it.
  if(Buffer.byteLength(JSON.stringify(report),"utf8")>18000){
    report.answer={state:"inconclusive",reason:"response_too_large",action:null};report.coverage="partial";report.gaps=["response_too_large"];report.nextStep=null;
  }
  const tool=defineObservationTool({id:"investigations/"+name,name,
    description:"Opt-in revenue candidate, read-only host selection. "+p.question+" "+p.limits.join(" "),
    input:obj({}),findings,run:async()=>report});
  const due=(c.candidate==="REV-10"?report.answer.rows??[]:[]).map(row=>row.dueBy).filter(t=>Number.isSafeInteger(t)&&t>startedAt);
  const expiresAt=Math.min(startedAt+300,...due);
  return new Map([[name,{...tool,async invoke(args,abort){
    const now=clock();
    if(now<startedAt||now>=expiresAt)return errorResult("snapshot_expired");
    return tool.invoke(args,abort);
  }}]]);
}
