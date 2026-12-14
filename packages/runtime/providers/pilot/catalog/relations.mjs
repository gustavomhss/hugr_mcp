// Trusted catalog entries. Provider answers alone do not establish these
// relationships. Each host must supply the listed collections in one scope.
const relations = {
  order: {
    questions:['investigate_deployment_regression','investigate_payment_failure'],
    capabilities:[
      {measure:'payment_outcome',source:'stripe/payment_failure_triage',requires:['orders','attempts']},
      {measure:'release_exposure',source:'sentry/deploy_regression_report',requires:['requests']},
    ],
    events:{
      requests:{field:'revision',values:['candidate','baseline','any'],resolve:'scope'},
      attempts:{field:'state',values:['failed','captured','pending']},
    },
    outcome:['any','failed_only','recovered','unresolved'],groupBy:['revision','route'],
    fields:['ref','amountMinor','currency','revision','route','trace'],
    total:'Distinct matched orders and original order value in minor units at the host cutoff.',
  },
  service: {
    hostEvents:true,
    questions:['investigate_incident_blast_radius','investigate_deployment_regression'],
    capabilities:[
      {measure:'deployment_outcome',source:'vercel/deployment_failure_triage',requires:['services','deployments']},
      {measure:'service_impact',source:'pagerduty/incident_health_snapshot',requires:['incidents']},
    ],
    events:{
      deployments:{field:'outcome',values:['succeeded','failed']},
      incidents:{field:'event',values:['opened']},
    },
    outcome:['any'],groupBy:['team','tier'],fields:['ref','team','tier','trace'],
    total:'Distinct mapped services with matching events in the production window.',
  },
};

export const entities = Object.freeze(Object.keys(relations));
export function relation(by) {
  if (typeof by!=='string' || !Object.hasOwn(relations,by)) throw new TypeError('invalid_correlation');
  return structuredClone(relations[by]);
}
export const collectionsFor = by => relation(by).capabilities.flatMap(c=>c.requires);
export const sourcesFor = by => relation(by).capabilities.map(c=>c.source);

export function correlationContract(by='order') {
  const {events,outcome,groupBy,fields,total} = relation(by);
  const sequence={steps:[2,4],requiredSources:Object.keys(events)};
  for (const [name,event] of Object.entries(events)) sequence[name]={[event.field]:event.values};
  sequence.withinSeconds='Each step after the first requires a gap of 1 to withinSeconds (max 2592000).';
  const contract={version:1,operation:'correlate',by,sequence,outcome,groupBy,fields,total};
  // Keep existing order fingerprints stable. Service mappings require
  // explicit provider bindings in addition to the diagnostic contracts.
  if (relation(by).hostEvents) contract.requiresHost=relation(by).capabilities;
  return contract;
}
