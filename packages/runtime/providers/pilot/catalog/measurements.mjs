// Source-qualified metadata only. A metric always follows the perspective
// named here, even when the provider reports a subtraction in reverse.
const delta=(metric,unit,left,right,unknown,reverse=false)=>({
  metric,unit,formula:reverse?right+' - '+left:left+' - '+right,
  positive:left+' exceeds '+right,negative:left+' is below '+right,
  factor:reverse?-1:1,unknown,
});
const residual=period=>({unit:'source units',formula:period+' opening + admitted - completed - other terminal - closing',
  positive:'unaccounted decrease',negative:'unaccounted increase',unknown:'incomplete window'});
const semantics=new Map([
  ['aws-lambda/event_source_triage',{
    'rows[].boundaryDifference':delta('openingChange','source units','next opening','previous closing',
      'partition or unit mismatch, gap, overlap or incomplete window',true),
    'rows[].beforeResidual':residual('previous'),
    'rows[].afterResidual':residual('next'),
  }],
  ['pagerduty/escalation_resolver',{
    'transfers[].lateSeconds':{unit:'seconds',formula:'max(0, acknowledgement - request - deadline duration)',
      positive:'acknowledgement after deadline',unknown:'transfer without valid acknowledgement'},
    'transfers[].responseSeconds':{unit:'seconds',formula:'acknowledgement - request',
      positive:'elapsed response time',unknown:'transfer without valid acknowledgement'},
  }],
  ['vercel/build_cache_health',{
    'rows[].deltaSeconds':delta('stageChange','seconds','current duration','comparable median',
      'missing current duration or fewer than three historical samples'),
    'rows[].medianSeconds':{unit:'seconds',formula:'median duration of the earlier comparable stages',
      unknown:'fewer than three historical samples'},
  }],
  ['vercel/artifact_storage_audit',{
    'rows[].delta':delta('artifactChange','bytes','revised size','baseline size',
      'unknown inventory state. A proven absent file contributes zero'),
    netBytes:delta('netChange','bytes','known growth','known shrinkage','incomplete inventory'),
    knownGrowth:{unit:'bytes',formula:'sum of positive known file deltas',positive:'growth before subtracting shrinkage'},
  }],
  ['stripe/price_migration_verifier',{
    'items[].differenceMinor':delta('subtotalChange','currency minor units','first regular subtotal','expected subtotal',
      'no target line. Check the price separately'),
  }],
  ['stripe/balance_fund_flow_reconciliation',{
    'intervals[].differenceMinor':delta('balanceGap','currency minor units','closing balance','(prior balance + interval net)','never null'),
  }],
]);

export function measurement(source,field){
  const fields=semantics.get(source);
  if(fields&&Object.hasOwn(fields,field))return structuredClone(fields[field]);
}

export function describeMeasurements(entry){
  const values=semantics.get(entry.source);
  if(!values)return entry;
  return {...entry,measurements:structuredClone(values),
    interpretation:'formula gives the raw field. For a named metric, multiply the raw field by factor. Positive and negative describe the metric. Null is unknown.'};
}

// Restrict the index to the session's source IDs. Detailed notes remain
// available on demand, with no prompt-dependent ranking or source choice.
export function measurementIndex(sources){
  return Object.fromEntries(sources.filter(s=>semantics.has(s)).map(source=>[
    source,Object.entries(semantics.get(source)).map(([path,def])=>
      def.metric?path+' ('+def.metric+')':path),
  ]));
}

export function metricField(source,metric){
  if(typeof metric!=='string')return;
  const pair=Object.entries(semantics.get(source)??{}).find(([,def])=>def.metric===metric);
  if(pair)return {field:pair[0],factor:pair[1].factor};
}
