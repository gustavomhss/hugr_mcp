import { z } from "zod";
import { operations } from "./core.mjs";
import { focusCost } from "./focus.mjs";

const segment=z.string().regex(/^[A-Za-z0-9_-][A-Za-z0-9_.-]{0,127}$/);
const alias=z.string().regex(/^[A-Za-z0-9_.:@/-]{1,180}$/);
const uuid=z.string().uuid();
const revision=z.string().regex(/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/);
const digest=z.string().regex(/^sha256:[a-f0-9]{64}$/);
const time=z.int().min(0).max(4102444799);
const pos=z.int().positive().max(Number.MAX_SAFE_INTEGER);
const count=z.int().min(0).max(Number.MAX_SAFE_INTEGER);
const select=(schema,key,max=8)=>z.array(schema).min(1).max(max).refine(xs=>new Set(xs.map(key)).size===xs.length);
const window={start:time,end:time};
const validWindow=o=>o.start<o.end&&o.end-o.start<=31*86400;
const ci={scope:alias,expectedRevision:revision,...window};
const issue=z.strictObject({id:segment,revision});
const receipt=z.strictObject({id:alias,channel:alias,change:alias,at:time});
const communication={scope:alias,channel:alias,change:alias,receipt:receipt.nullable(),deadline:time,...window};
const validComm=o=>validWindow(o)&&o.deadline>=o.start&&o.deadline<o.end;
const raw={
  github:z.strictObject({...ci,owner:segment,repo:segment,workflow:pos,attempts:select(z.strictObject({run:pos,attempt:pos.max(100)}),x=>x.run+"."+x.attempt),deployment:pos,environment:segment}).refine(validWindow),
  gitlab:z.strictObject({...ci,project:pos,ref:alias,pipelineSource:segment,pipelines:select(pos,x=>x)}).refine(validWindow),
  circleci:z.strictObject({...ci,projectSlug:z.string().regex(/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/).max(180),workflowName:alias,workflows:select(z.strictObject({pipeline:uuid,workflow:uuid}),x=>x.workflow)}).refine(validWindow),
  linear:z.strictObject({scope:alias,team:uuid,expectedRevision:revision,issues:select(issue,x=>x.id)}),
  jira:z.strictObject({scope:alias,cloud:uuid,project:segment,expectedRevision:revision,issues:select(issue,x=>x.id)}),
  slack:z.strictObject({...communication,team:segment,channel:segment}).refine(validComm),
  teams:z.strictObject({...communication,team:uuid,channel:z.string().regex(/^19:[A-Za-z0-9_-]+@thread\.(?:tacv2|skype)$/).max(128)}).refine(validComm),
  kubernetes:z.strictObject({scope:alias,namespace:segment,deployment:segment,uid:uuid,generation:pos}),
  google:z.strictObject({scope:alias,project:segment,location:segment,service:segment,expectedRevision:alias}),
  azure:z.strictObject({scope:alias,subscription:uuid,group:segment,app:segment,expectedRevision:segment,minimumReplicas:count}),
  digitalocean:z.strictObject({scope:alias,app:uuid,expectedDeployment:uuid}),
  railway:z.strictObject({scope:alias,project:uuid,service:uuid,environment:uuid,instance:uuid,expectedDeployment:uuid}),
  render:z.strictObject({scope:alias,service:segment,expectedRevision:revision,expectedDeployment:segment,deployments:select(segment,x=>x)}).refine(o=>o.deployments.includes(o.expectedDeployment)),
  fly:z.strictObject({scope:alias,app:segment,machines:select(segment,x=>x),image:digest,minimum:count}).refine(o=>o.minimum<=o.machines.length),
};
const evidence=z.strictObject({id:alias,state:alias,revision:revision.nullable(),at:time.nullable(),count:count.nullable(),reference:alias.nullable()});
const answer=z.strictObject({scope:alias,window:z.tuple([time,time]).nullable(),observedAt:time,decision:alias,coverage:z.enum(["complete","partial"]),gaps:z.array(alias).max(12),evidence:z.array(evidence).max(48)});
const questions={
 github:"Did the expected revision recover in the selected workflow, or did only another revision pass? Check the selected deployment report.",
 gitlab:"Did selected pipelines for the expected full revision recover, or did a later different revision pass?",
 circleci:"Did the selected workflow name recover on the expected full revision, or only on another revision?",
 linear:"Which explicitly change-linked issue commitments remain incomplete?",
 jira:"Which explicitly change-linked issue commitments remain incomplete?",
 slack:"Does the selected channel metadata and host receipt support timely notification of this change?",
 teams:"Does the selected channel metadata and host receipt support timely notification of this change?",
 kubernetes:"Has the expected generation achieved available and updated replica capacity, or is old capacity masking an incomplete rollout?",
 google:"Is the expected Cloud Run revision ready and allocated traffic, or merely created?",
 azure:"Is the expected Container Apps revision reported ready and app running, or is the old revision still ready?",
 digitalocean:"Is the intended App Platform deployment active, or is an earlier deployment active while the candidate failed?",
 railway:"Is the expected deployment reported successful in the selected service instance, distinct from configured replica count?",
 render:"Is the expected Git revision live, or is a selected old deployment live while the intended one failed?",
 fly:"Do selected machines with the expected image and passing checks meet the host's minimum?",
};
export const collectors=Object.fromEntries(Object.entries(raw).map(([provider,config])=>{
 const id="02-delivery/"+provider;
 return [id,{name:"delivery_"+provider,description:questions[provider],kind:"hybrid",config,answer,reportSizeFailure:true,async collect(options,io){
   const o=config.parse(options);
   const result=answer.parse({...await operations[provider](o,io),observedAt:io.now});
   if(Buffer.byteLength(JSON.stringify(result))>17500)throw Error("response_too_large");
   return result;
 }}];
}));

const focusRow=z.strictObject({
 recordId:alias,BillingAccountId:alias,ResourceId:z.string().min(1).max(512),BillingCurrency:z.string().regex(/^[A-Z]{3}$/),
 ChargePeriodStart:time,ChargePeriodEnd:time,ChargeCategory:z.literal("Usage"),
 ChargeClass:z.union([z.literal(""),z.null()]),BilledCost:z.string().regex(/^-?\d{1,9}(?:\.\d{1,6})?$/),
});
const focusConfig=provider=>z.strictObject({
 provider:z.literal(provider),focusVersion:z.literal("1.0"),basis:z.literal("BilledCost"),scope:alias,account:alias,
 resource:z.string().min(1).max(512),currency:z.string().regex(/^[A-Z]{3}$/),window:z.tuple([time,time]),
 coverage:z.enum(["complete","partial"]),confirmedZero:z.boolean(),exportId:alias,records:select(focusRow,x=>x.recordId,48).or(z.tuple([])),
}).refine(o=>o.window[0]<o.window[1]&&o.window[1]-o.window[0]<=31*86400);
const focusAnswer=z.strictObject({
 catalog:z.strictObject({id:alias,capability:z.literal("cost.selected_resource_usage_billed.v1"),unit:z.literal("microcurrency"),grain:z.literal("selected_resource_usage_charge"),timeBasis:z.literal("charge_period_utc"),aggregation:z.literal("sum_billed_cost_usage"),scope:alias,currency:z.string().regex(/^[A-Z]{3}$/)}),
 observation:z.strictObject({window:z.tuple([time,time]),value:z.int().nullable(),coverage:z.enum(["complete","partial"]),evidence:z.array(alias).min(1).max(49)}),
});
for(const provider of ["aws","azure"]){
 const id="02-delivery/"+provider+"_focus",config=focusConfig(provider);
 collectors[id]={name:"delivery_"+provider+"_focus",description:"What was the billed usage cost for one explicitly selected resource in a complete FOCUS 1.0 export window?",kind:"local",config,answer:focusAnswer,async collect(options){return focusAnswer.parse(focusCost(config.parse(options)))}};
}
