// Public contracts only. Never consult selection values, fetch observations or
// infer filters, expansion budgets or identity links from the question.
import {catalogEntry} from '../catalog/diagnostics.mjs';
import {describeMeasurements} from '../catalog/measurements.mjs';
import {identityKeys} from '../planner/keys.mjs';
import {describeAvailability} from './availability.mjs';
import {portable} from '../catalog/portable.mjs';

export function composeDraft(sources) {
  if(!Array.isArray(sources)||!sources.length||sources.length>6||
    (sources.length===1&&!portable.has(sources[0])))throw TypeError('invalid_draft_sources');
  const from=[],select={},choices={};
  for(const source of sources){
    if(typeof source!=='string')throw TypeError('unknown_source');
    const entry=describeMeasurements(catalogEntry(source));
    const paths=Object.keys(entry.fields);
    // Keep the initial projection scalar where possible. Using an arbitrary
    // row field would silently change the grain of the starter report.
    const scalar=paths.filter(p=>!p.includes('[]'));
    const optional=describeAvailability(undefined,source)?.optionalFields??[];
    const field=scalar.find(p=>p!=='live'&&!entry.nullableFields?.includes(p)&&!optional.includes(p))??scalar[0]??paths[0];
    const as='s'+(from.length+1);
    from.push({as,source});
    select[as+'_'+field.split('.').at(-1).slice(0,28)]=as+'.'+field;
    const arrays=[...new Set(paths.filter(p=>p.includes('[]')).map(p=>p.split('.')[0]))];
    const metrics=Object.fromEntries(Object.entries(entry.measurements??{})
      .filter(([,m])=>m.metric).map(([path,m])=>[m.metric,path]));
    const keys=identityKeys(source).filter(k=>k.on.some(p=>p.includes('[]')));
    choices[as]={
      ...keys.length?{rowIdentities:keys}:{},
      ...arrays.length?{arrays}:{},
      ...Object.keys(metrics).length?{metrics}:{},
      ...entry.input.required?.length?{requiredArgs:[...entry.input.required]}:{},
      ...entry.profile==='focus'?{requireCurrency:entry.currencyFormat}:{},
    };
  }
  return {declaration:{operation:'compose',from,select,output:{pageSize:10}},choices};
}
