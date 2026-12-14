// Trusted catalog entries. Provider answers alone do not establish these
// relationships. Each host must supply the listed collections in one scope.
import mapped from './entities.json' with {type:'json'};
import { mappedRelation } from './mapped.mjs';

export const mappedEntities=Object.freeze(Object.keys(mapped));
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
};
for (const by of mappedEntities) {
  if (Object.hasOwn(relations,by)) throw TypeError('duplicate_relation');
  relations[by]=mappedRelation(by,mapped[by]);
}
if (new Set(mappedEntities.map(by=>relations[by].mapping.population)).size!==mappedEntities.length)
  throw TypeError('duplicate_population');

export function evidenceEntity(evidence) {
  const present=mappedEntities.filter(by=>Object.hasOwn(evidence??{},relations[by].mapping.population));
  if (present.length>1) throw TypeError('mixed_populations');
  return present[0]??'order';
}

export const entities = Object.freeze(Object.keys(relations));
export function relation(by, streams) {
  if (typeof by!=='string' || !Object.hasOwn(relations,by)) throw new TypeError('invalid_correlation');
  const selected=structuredClone(relations[by]);
  if (!streams || !selected.mapping) return selected;
  const {mapping,events,capabilities}=selected;
  const keys=Object.keys(events);
  const requested=new Set(streams);
  if (requested.size<mapping.minimum || [...requested].some(k=>!Object.hasOwn(events,k)))
    throw TypeError('invalid_correlation_streams');
  // Always use catalog order, independently of the order of events in YAML.
  selected.capabilities=[];
  mapping.providers=[];
  for (const [i,key] of keys.entries()) {
    if (!requested.has(key)) { delete events[key]; continue; }
    const cap=capabilities[i];
    cap.requires=selected.capabilities.length ? [key] : [mapping.population,key];
    selected.capabilities.push(cap);
    mapping.providers.push(cap.source.split('/')[0]);
  }
  return selected;
}
export const queryStreams = intent => intent?.sequence?.map(step=>step.from);
export const collectionsFor = (by,streams) => relation(by,streams).capabilities.flatMap(c=>c.requires);
export const sourcesFor = (by,streams) => relation(by,streams).capabilities.map(c=>c.source);

export function correlationContract(by='order',streams) {
  const {events,outcome,groupBy,fields,total,mapping,capabilities} = relation(by,streams);
  const sequence={steps:[2,4],requiredSources:Object.keys(events)};
  if (mapping?.minimum>=3) {
    sequence.steps=[mapping.minimum,6];
    sequence.minimumSources=mapping.minimum;
    sequence.availableSources=Object.keys(events);
    if (sequence.availableSources.length>mapping.minimum) delete sequence.requiredSources;
    sequence.sameRevision=Object.keys(events).filter(k=>events[k].sameRevision);
  }
  for (const [name,event] of Object.entries(events)) sequence[name]={[event.field]:event.values};
  sequence.withinSeconds='Each step after the first requires a gap of 1 to withinSeconds (max 2592000).';
  const contract={version:1,operation:'correlate',by,sequence,outcome,groupBy,fields,total};
  // Keep v1 order and explicit mapping pins stable. Additional identity
  // semantics must be pinned when inferring a population from provider events.
  if (mapping) contract.requiresHost=capabilities;
  if (mapping && mapping.identity!=='mapping') contract.identity=mapping.identity;
  return contract;
}
