// Scoped, read-only snapshot collection. The scope is chosen by the local
// operator/host, not discovered from the account. The collector is not registered
// with MCP and never obtains credentials or constructs a client.
import { z } from "zod";
import { DescribeDBInstancesCommand, DescribeReservedDBInstancesCommand, type RDSClient } from "@aws-sdk/client-rds";
import { classifyError, type DegradedCode } from "@hugr-datadog/shared/protocol";
import { CostSnapshotSchema, type CostSnapshot } from "./assessment.js";

export const MAX_SELECTED_INSTANCES = 10;
export const MAX_RESERVATION_PAGES = 4;
export const MAX_RESERVATION_RECORDS = 100;
const dbId = z.string().min(1).max(63).regex(/^[a-z][a-z0-9-]*$/).refine(s=>!s.endsWith("-")&&!s.includes("--"));
export const CostScopeSchema = z.strictObject({
  region:z.string().min(3).max(32).regex(/^[a-z][a-z0-9-]+$/),
  instanceIds:z.array(dbId).min(1).max(MAX_SELECTED_INSTANCES),
  includeReservations:z.boolean(),
}).refine(s=>new Set(s.instanceIds).size===s.instanceIds.length,{message:"Duplicate instance selection"});
export type CostScope = z.infer<typeof CostScopeSchema>;
type Instance = CostSnapshot["instances"]["records"][number];
type Reservation = CostSnapshot["reservations"]["records"][number];

export interface CostReader {
  region():Promise<string>;
  instance(id:string, signal:AbortSignal):Promise<unknown>;
  reservations(marker:string|undefined, signal:AbortSignal):Promise<unknown>;
}
export function createRdsCostReader(client: RDSClient): CostReader {
  return {
    region:()=>client.config.region(),
    instance:(id,signal)=>client.send(new DescribeDBInstancesCommand({DBInstanceIdentifier:id}),{abortSignal:signal}),
    reservations:(marker,signal)=>client.send(new DescribeReservedDBInstancesCommand({MaxRecords:100,...(marker===undefined?{}:{Marker:marker})}),{abortSignal:signal}),
  };
}

export interface ObservationGap {
  source:"instances"|"reservations";
  code:DegradedCode;
  /** A fixed, non-sensitive explanation, never a raw upstream error. */
  reason:string;
  instanceId?:string;
}
export interface CollectedCostSnapshot {
  scope:CostScope;
  snapshot:CostSnapshot;
  gaps:ObservationGap[];
  instanceCalls:number;
  reservationCalls:number;
}
const instanceResponse=z.object({
  DBInstances:z.array(z.object({
    DBInstanceIdentifier:dbId,
    DBInstanceClass:z.string().max(60).regex(/^db\.[a-z0-9]+\.[a-z0-9]+$/).nullish(),
    StorageType:z.string().min(1).max(30).regex(/^[a-z0-9-]+$/).nullish(),
    AllocatedStorage:z.number().int().positive().max(1_000_000).nullish(),
  })).max(1),
  Marker:z.string().max(2048).optional(),
});
const reservationResponse=z.object({
  ReservedDBInstances:z.array(z.object({
    ReservedDBInstanceId:z.string().min(1).max(80).regex(/^[a-zA-Z0-9_-]+$/),
    DBInstanceClass:z.string().max(60).regex(/^db\.[a-z0-9]+\.[a-z0-9]+$/).nullish(),
    State:z.string().min(1).max(32),
    DBInstanceCount:z.number().int().nonnegative().max(1_000_000).nullish(),
  })).max(MAX_RESERVATION_RECORDS),
  Marker:z.string().min(1).max(2048).optional(),
});
const checkAbort=(signal:AbortSignal)=>{if(signal.aborted)throw new Error("cancelled");};
function providerCode(error:unknown):DegradedCode {
  // Only the taxonomy crosses this boundary; raw error messages are discarded.
  return classifyError(error).code;
}

export async function collectCostSnapshot(rawScope:unknown, reader:CostReader, signal:AbortSignal):Promise<CollectedCostSnapshot> {
  const scope=CostScopeSchema.parse(rawScope);
  checkAbort(signal);
  if(await reader.region()!==scope.region)throw new Error("configured_region_mismatch");
  checkAbort(signal);
  const instances:Instance[]=[];
  const reservations:Reservation[]=[];
  const gaps:ObservationGap[]=[];
  let instanceCalls=0, reservationCalls=0;
  for(const id of [...scope.instanceIds].sort()){
    checkAbort(signal);
    instanceCalls++;
    let raw:unknown;
    try{raw=await reader.instance(id,signal);}
    catch(error){
      checkAbort(signal);
      gaps.push({source:"instances",code:providerCode(error),reason:"Selected instance could not be read.",instanceId:id});
      continue;
    }
    checkAbort(signal);
    const p=instanceResponse.safeParse(raw);
    if(!p.success || p.data.Marker || (p.data.DBInstances[0] && p.data.DBInstances[0].DBInstanceIdentifier!==id)){
      gaps.push({source:"instances",code:"partial_data",reason:"Unexpected selected-instance response.",instanceId:id});
      continue;
    }
    const row=p.data.DBInstances[0];
    if(!row){
      gaps.push({source:"instances",code:"not_found",reason:"Selected instance was not returned.",instanceId:id});
      continue;
    }
    const record={id,instanceClass:row.DBInstanceClass??null,storageType:row.StorageType??null,allocatedGiB:row.AllocatedStorage??null};
    instances.push(record);
    if(record.instanceClass===null||record.storageType===null||record.allocatedGiB===null){
      gaps.push({source:"instances",code:"partial_data",reason:"Selected instance configuration has missing fields.",instanceId:id});
    }
  }
  let reservationState:CostSnapshot["reservations"]["state"]="unavailable";
  if(!scope.includeReservations){
    gaps.push({source:"reservations",code:"not_configured",reason:"Operator did not enable reservation context."});
  }else{
    const seenMarkers=new Set<string>(), seenIds=new Set<string>();
    let marker:string|undefined;
    let complete=false;
    for(let page=0;page<MAX_RESERVATION_PAGES;page++){
      checkAbort(signal);
      reservationCalls++;
      let raw:unknown;
      try{raw=await reader.reservations(marker,signal);}
      catch(error){
        checkAbort(signal);
        gaps.push({source:"reservations",code:providerCode(error),reason:"Reservation context could not be read completely."});
        break;
      }
      checkAbort(signal);
      const p=reservationResponse.safeParse(raw);
      if(!p.success){
        gaps.push({source:"reservations",code:"partial_data",reason:"Invalid reservation page."});
        break;
      }
      // Retain only validated, non-duplicate observations. Do not infer that
      // unknown reservation states are inactive.
      let invalid=false;
      const knownStates=new Set(["active","payment-pending","payment-failed","retired"]);
      for(const row of p.data.ReservedDBInstances){
        if(seenIds.has(row.ReservedDBInstanceId)||!knownStates.has(row.State)||reservations.length>=MAX_RESERVATION_RECORDS){
          invalid=true;continue;
        }
        seenIds.add(row.ReservedDBInstanceId);
        reservations.push({id:row.ReservedDBInstanceId,instanceClass:row.DBInstanceClass??null,active:row.State==="active",count:row.DBInstanceCount??null});
      }
      if(invalid){
        gaps.push({source:"reservations",code:"partial_data",reason:"Duplicate, unsupported or excess reservation observations."});
        break;
      }
      if(p.data.Marker===undefined){complete=true;break;}
      if(seenMarkers.has(p.data.Marker)||reservations.length>=MAX_RESERVATION_RECORDS){
        gaps.push({source:"reservations",code:"partial_data",reason:"Repeated cursor or reservation record limit reached."});
        break;
      }
      seenMarkers.add(p.data.Marker);
      marker=p.data.Marker;
      if(page===MAX_RESERVATION_PAGES-1)gaps.push({source:"reservations",code:"partial_data",reason:"Reservation page limit reached."});
    }
    reservationState=complete?"complete":reservations.length?"partial":"unavailable";
    if(complete&&reservations.some(r=>r.active&&(r.instanceClass===null||r.count===null))){
      gaps.push({source:"reservations",code:"partial_data",reason:"Active reservation metadata is incomplete."});
    }
  }
  checkAbort(signal);
  const instanceState=instances.length===0?"unavailable":
    gaps.some(g=>g.source==="instances")?"partial":"complete";
  return {
    scope,snapshot:CostSnapshotSchema.parse({instances:{state:instanceState,records:instances},reservations:{state:reservationState,records:reservations}}),
    gaps,instanceCalls,reservationCalls,
  };
}
