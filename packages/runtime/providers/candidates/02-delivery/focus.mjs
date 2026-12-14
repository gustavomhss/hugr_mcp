// Normalized, host-selected FOCUS 1.0 line items. No file paths or account queries.
// recordId is host provenance (immutable export identity + row number), not a FOCUS column.
export function focusCatalog(o){
 return {id:"02-delivery/"+o.provider+"_focus",capability:"cost.selected_resource_usage_billed.v1",unit:"microcurrency",grain:"selected_resource_usage_charge",timeBasis:"charge_period_utc",aggregation:"sum_billed_cost_usage",scope:o.scope,currency:o.currency};
}
export function focusCost(o){
 const fail=(code)=>{throw Error(code)};
 if(!["aws","azure"].includes(o.provider)||o.focusVersion!=="1.0"||o.basis!=="BilledCost")fail("incompatible_basis");
 const [start,end]=o.window;
 if(!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||start>=end||end-start>31*86400)fail("invalid_window");
 if(!Array.isArray(o.records)||o.records.length>48)fail("read_limit");
 let total=0n;const seen=new Set();
 for(const r of o.records){
   if(seen.has(r.recordId))fail("conflicting_evidence");
   seen.add(r.recordId);
   if(r.BillingAccountId!==o.account||r.ResourceId!==o.resource)fail("scope_mismatch");
   if(r.BillingCurrency!==o.currency)fail("incompatible_currency");
   if(r.ChargeCategory!=="Usage"||(r.ChargeClass!==""&&r.ChargeClass!==null))fail("incompatible_basis");
   if(!Number.isSafeInteger(r.ChargePeriodStart)||!Number.isSafeInteger(r.ChargePeriodEnd)||r.ChargePeriodStart<start||r.ChargePeriodEnd>end||r.ChargePeriodStart>=r.ChargePeriodEnd)fail("incompatible_window");
   if(typeof r.BilledCost!=="string"||!/^ -?\d{1,9}(?:\.\d{1,6})?$/.test(" "+r.BilledCost))fail("invalid_amount");
   const [whole,frac=""]=r.BilledCost.replace(/^-/,"").split(".");
   total+=(r.BilledCost.startsWith("-")?-1n:1n)*(BigInt(whole)*1000000n+BigInt(frac.padEnd(6,"0")));
 }
 if(o.confirmedZero&&o.records.length)fail("conflicting_evidence");
 const complete=o.coverage==="complete"&&(o.records.length>0||o.confirmedZero===true);
 if(total>BigInt(Number.MAX_SAFE_INTEGER)||total<BigInt(Number.MIN_SAFE_INTEGER))fail("amount_overflow");
 return {
  catalog:focusCatalog(o),
  observation:{window:o.window,value:complete?Number(total):null,coverage:complete?"complete":"partial",evidence:[o.exportId,...seen]},
 };
}
