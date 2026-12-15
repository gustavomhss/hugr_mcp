// Availability describes the answer contract without collecting any data.
// An omitted property and a present property whose value is null are distinct.
import {diagnosticContracts,diagnosticFields} from '../../composition/contracts.mjs';

function optional(node,parts) {
  if(!node||node.type==='null'||!parts.length) return false;
  const variants=node.oneOf??node.anyOf;
  if(variants) return variants.some(branch=>optional(branch,parts));
  const [part,...rest]=parts;
  const array=part.endsWith('[]'),name=array?part.slice(0,-2):part;
  if(!node.required?.includes(name)) return true;
  const child=node.properties?.[name];
  return optional(array?child?.items:child,rest);
}

// Only mark paths whose omission follows directly from a reviewed collector's
// mode switch. Never inspect observed rows or treat unknown coverage as absent.
function omittedRoots(source,o) {
  switch(source) {
    case 'stripe/price_migration_verifier':
      return o.resumeInvoices===true?[]:['scan'];
    case 'stripe/terminal_fleet_audit':
      return o.comparePrevious&&o.expected?[]:[
        'previousAt','recentChanges','persistentMoves','confirmedDeviations',
        'readers[].previousStore','readers[].persistentMove',
      ];
    case 'stripe/fraud_coverage_gap_analysis':
      return o.minimumReviewSeconds===undefined?['minimumReviewSeconds']:[];
    case 'vercel/edge_config_investigation':
      return o.plan?[]:['assessment[]'];
    case 'vercel/access_group_restructure_audit':
      return o.approvedGroups?[]:['stateDifferences[]'];
    case 'vercel/feature_flag_deployment_state':
      return Array.isArray(o.plan?.changes)?['stateDifferences[]']:[];
    default:
      return [];
  }
}

export function describeAvailability(config,source) {
  const contract=diagnosticContracts().get(source);
  if(!contract) return;
  const {fields}=diagnosticFields([source])[source];
  const optionalFields=Object.keys(fields).filter(field=>
    fields[field]!=='array'&&optional(contract.answer,field.split('.'))).sort();
  if(!optionalFields.length) return;
  const options=config?.publishDataModes===true&&config.host.sources?.find(s=>s.id===source)?.options;
  const absent=options?omittedRoots(source,options):[];
  const unavailableFields=optionalFields.filter(field=>absent.some(root=>field===root||field.startsWith(root+'.')));
  return {optionalFields,...unavailableFields.length?{unavailableFields}:{}};
}

// A projection may report an absent value. A predicate or join key needs a
// value, so stop before pinning the query instead of producing a false zero.
export function checkAvailability(config,intent) {
  if(config?.publishDataModes!==true||intent.operation!=='compose') return;
  for(const [i,step] of intent.from.entries()) {
    const absent=describeAvailability(config,step.source)?.unavailableFields;
    if(!absent) continue;
    for(const key of ['require','where','on']) {
      for(const [j,rule] of (step[key]??[]).entries()) {
        const field=key==='on'?rule:rule.field;
        if(absent.includes(field)) return {
          error:'unavailable_field',as:step.as,field,
          path:'from['+i+'].'+key+'['+j+']'+(key==='on'?'':'.field'),
          hint:'This optional field is absent in this scope. If the evidence is mandatory, stop. Otherwise correct the declaration before saving.',
        };
      }
    }
  }
}
