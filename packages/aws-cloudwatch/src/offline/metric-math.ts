// Pure numerical helpers for operator-supplied metric snapshots.
// No SDK clients, credentials, or provider calls.
import { z } from "zod";
import { epochSeconds } from "@hugr-datadog/shared/protocol/snapshot";

export const metricValue=z.number().min(-1_000_000_000).max(1_000_000_000);
export const periodSeconds=z.number().int().min(1).max(86400);
export const windowShape={windowStart:epochSeconds,windowEnd:epochSeconds,periodSeconds};
export type MetricWindow={windowStart:number;windowEnd:number;periodSeconds:number};
export function slotCount(start:number,end:number,period:number):number|null{
  const n=(end-start)/period;
  return Number.isSafeInteger(n)&&n>0?n:null;
}
export function isSlot(at:number,start:number,end:number,period:number):boolean{
  return at>=start&&at<end&&(at-start)%period===0;
}
export function missingSlots(start:number,end:number,period:number,observed:ReadonlySet<number>):number[]{
  const missing:number[]=[];
  for(let at=start;at<end;at+=period)if(!observed.has(at))missing.push(at);
  return missing;
}
// Neumaier compensated sum. Ordering is normalized by timestamp before use.
// Results retain binary64 precision; no decimal/exact-arithmetic claim.
export function sum(values:number[]):number {
  let total=0,correction=0;
  for(const value of values){
    const next=total+value;
    correction+=Math.abs(total)>=Math.abs(value)?(total-next)+value:(value-next)+total;
    total=next;
  }
  return total+correction;
}
export function mean(values:number[]):number|null{
  return values.length?(values.every(v=>v===values[0])?values[0]!:sum(values)/values.length):null;
}
export function sampleDeviation(values:number[],center:number):number|null{
  if(values.length<2)return null;
  if(values.every(v=>v===values[0]))return 0;
  const deviations=values.map(v=>v-center);
  const scale=Math.max(...deviations.map(Math.abs));
  if(scale===0)return 0;
  // Scale before squaring so very small deviations are less likely to underflow.
  return scale*Math.sqrt(sum(deviations.map(v=>(v/scale)**2))/(values.length-1));
}
