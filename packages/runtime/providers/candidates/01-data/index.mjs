import {z} from "zod";
import {collectProvider,providers} from "./adapters.mjs";
import {validateOptions} from "./cohort.mjs";
const alias=z.string().regex(/^[A-Za-z0-9][A-Za-z0-9_.:/-]{0,95}$/);
const uint=z.int().min(0);
const sha=z.string().regex(/^[a-f0-9]{64}$/);
const window=z.tuple([uint,uint]);
const semantic=z.strictObject({capability:z.literal("work.completed.v1"),unit:z.literal("count"),
  grain:z.literal("cohort_record"),timeBasis:z.literal("completed_at_utc"),
  aggregation:z.literal("sum_disjoint_records"),scope:alias,currency:z.null()});
const coverage=z.enum(["complete","partial","absent"]);
export const config=z.strictObject({source:alias,semantic,before:window,after:window,
  cohorts:z.array(alias).min(1).max(16),coverage:z.enum(["complete","partial"])}).superRefine((v,ctx)=>{
    try{validateOptions(v);}catch{ctx.addIssue({code:"custom",message:"invalid_selection"});}
  });
const nullableNumber=z.number().finite().nullable();
const nullableCount=uint.nullable();
const cohort=z.strictObject({cohort:alias,records:uint,numerator:nullableCount,
  denominator:nullableCount,rate:nullableNumber});
const period=z.strictObject({window,cohorts:z.array(cohort).max(16),numerator:nullableCount,
  denominator:nullableCount,rate:nullableNumber});
const observation=z.strictObject({window,value:nullableCount,coverage,evidence:z.array(sha).length(1)});
export const answer=z.strictObject({source:alias,semantic,before:period,after:period,
  observations:z.strictObject({before:observation,after:observation}),
  comparison:z.strictObject({status:z.enum(["comparable","inconclusive"]),countDelta:z.int().nullable(),
    rawDelta:nullableNumber,fixedMixAfterRate:nullableNumber,withinDelta:nullableNumber,
    mixDelta:nullableNumber,volumeDelta:nullableNumber,rateRelatedCountDelta:nullableNumber}),
  rowsRead:uint.max(128),duplicateKeys:uint.max(128),
  gaps:z.array(z.enum(["truncated","duplicate_key","source_partial","missing_cohort",
    "missing_denominator","zero_denominator"])).max(6),evidence:sha});
export const collectors=Object.freeze(Object.fromEntries(providers.map(provider=>[
  "01-data/"+provider+"_cohort",
  Object.freeze({name:"candidate_"+provider+"_cohort_shift",kind:["csv","json","parquet"].includes(provider)?"local":"direct",
    description:"Does completed work change because of volume, cohort mix or within-cohort completion rates? Reconcile the same selected population against an alternate source. Host-bound records; no causal claim.",
    config,answer,async collect(options,io){return answer.parse(await collectProvider(provider,config.parse(options),io));}})
])));
