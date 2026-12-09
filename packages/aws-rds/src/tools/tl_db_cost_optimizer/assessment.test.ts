import { describe, it, expect } from "vitest";
import { assessCostSnapshot, CostAssessmentSchema, type CostSnapshot } from "./assessment.js";

const instance=(id:string,instanceClass="db.m5.large",storageType="gp3")=>({id,instanceClass,storageType,allocatedGiB:50});
const base=():CostSnapshot=>({
  instances:{state:"complete",records:[instance("a","db.r4.large","gp2"),instance("b"),instance("c","db.m5.large","gp2")]},
  reservations:{state:"complete",records:[{id:"r1",instanceClass:"db.m5.large",active:true,count:1}]},
});
describe("offline RDS FinOps assessment",()=>{
  it("computes a transparent review fraction, not a savings estimate",()=>{
    const a=assessCostSnapshot(base());
    expect(a).toMatchObject({status:"observed",observedInstances:3,fullyAssessableInstances:3,flaggedAssessableInstances:2,reviewSharePercent:66.67,estimatedSavingsUsd:null});
    expect(a.findings.map(f=>[f.id,f.rule])).toEqual([["a","review_gp2_storage"],["a","review_older_class"],["c","review_gp2_storage"]]);
    expect(CostAssessmentSchema.safeParse(a).success).toBe(true);
  });
  it("never claims matching reservation counts are actual coverage",()=>{
    const a=assessCostSnapshot(base());
    expect(a.classCounts).toContainEqual({instanceClass:"db.m5.large",observedInstances:2,observedActiveReservedUnits:1});
    expect(a.limitations.join(" ")).toContain("actual reservation coverage are unknown");
  });
  it("does not turn a failed reservation query into zero reservation units",()=>{
    for(const state of ["partial","unavailable"] as const){
      const s=base();s.reservations={state,records:[]};
      expect(assessCostSnapshot(s).classCounts.every(c=>c.observedActiveReservedUnits===null)).toBe(true);
    }
  });
  it("distinguishes empty, unavailable, and incomplete observations",()=>{
    const s=base();s.instances={state:"complete",records:[]};
    expect(assessCostSnapshot(s)).toMatchObject({status:"empty",reviewSharePercent:null});
    s.instances.state="unavailable";expect(assessCostSnapshot(s)).toMatchObject({status:"unavailable",reviewSharePercent:null});
    s.instances.state="partial";expect(assessCostSnapshot(s)).toMatchObject({status:"partial",reviewSharePercent:null});
  });
  it("does not extrapolate a partial instance listing",()=>{
    const s=base();s.instances.state="partial";const a=assessCostSnapshot(s);
    expect(a.status).toBe("partial");expect(a.limitations.join(" ")).toContain("do not extrapolate");
  });
  it("keeps missing metadata distinct from a measured zero",()=>{
    const s=base();s.instances.records=[{id:"unknown",instanceClass:null,storageType:null,allocatedGiB:null}];
    expect(assessCostSnapshot(s)).toMatchObject({status:"insufficient",fullyAssessableInstances:0,reviewSharePercent:null});
    s.instances.records=[instance("ok")];
    expect(assessCostSnapshot(s)).toMatchObject({status:"observed",fullyAssessableInstances:1,reviewSharePercent:0});
  });
  it("excludes incomplete records from the denominator without dropping observed flags",()=>{
    const s=base();s.instances.records=[instance("ok"),{id:"partial",instanceClass:null,storageType:"gp2",allocatedGiB:null}];
    const a=assessCostSnapshot(s);expect(a).toMatchObject({status:"partial",fullyAssessableInstances:1,flaggedAssessableInstances:0,reviewSharePercent:0});
    expect(a.findings).toContainEqual({id:"partial",rule:"review_gp2_storage",instanceClass:null,storageType:"gp2"});
  });
  it("does not infer utilization from a resource name",()=>{
    const s=base();s.instances.records=[instance("dev-staging-test","db.m5.2xlarge")];
    expect(assessCostSnapshot(s).findings).toEqual([]);
  });
  it("treats missing active reservation metadata as unknown",()=>{
    const s=base();s.reservations.records.push({id:"r2",instanceClass:"db.m5.large",active:true,count:null});
    expect(assessCostSnapshot(s).classCounts.every(c=>c.observedActiveReservedUnits===null)).toBe(true);
  });
  it("is deterministic under input reordering",()=>{
    const s=base();const original=assessCostSnapshot(s);
    s.instances.records.reverse();s.reservations.records.reverse();
    expect(assessCostSnapshot(s)).toEqual(original);
  });
  it("rejects duplicate observations and contradictory source states",()=>{
    const s=base();s.instances.records.push({...s.instances.records[0]!});
    expect(()=>assessCostSnapshot(s)).toThrow();
    const q=base();q.instances.state="unavailable";expect(()=>assessCostSnapshot(q)).toThrow();
  });
  it("rejects unbounded or malformed input",()=>{
    const s=base();s.instances.records=Array.from({length:101},(_,i)=>instance("i"+i));
    expect(()=>assessCostSnapshot(s)).toThrow();
    const q=base();q.instances.records[0]!.allocatedGiB=-1;expect(()=>assessCostSnapshot(q)).toThrow();
  });
});
