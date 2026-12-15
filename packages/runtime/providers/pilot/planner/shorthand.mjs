// Authoring only. Expand to the existing projection language before the
// ordinary compiler checks types, population, output contract and digest.
import {invalid} from './diagnostics.mjs';
import {metricField} from '../catalog/measurements.mjs';

export function expandMetrics(declaration,reject){
  if(declaration.operation!=='compose'||!Array.isArray(declaration.from)||Object.hasOwn(declaration,'contracts'))return declaration;
  const from=declaration.from.map((step,i)=>{
    if(!step||typeof step!=='object'||Array.isArray(step))return step;
    const result={...step};
    for(const kind of ['where','require']){
      if(!Array.isArray(step[kind]))continue;
      result[kind]=step[kind].map((rule,j)=>{
        if(!rule||typeof rule!=='object'||!Object.hasOwn(rule,'metric'))return rule;
        const path='from['+i+'].'+kind+'['+j+']';
        const fail=error=>{
          if(!reject)throw error;
          // Diagnostic traversal preserves predicate indexes. No placeholder
          // is allowed to enter a real compilation.
          reject(error,path);
          return {field:'?',op:'eq',value:false};
        };
        const match=metricField(step.source,rule.metric);
        if(!match||Object.hasOwn(rule,'field'))return fail(invalid('invalid_metric',path,
          'one local metric or field','Use a named metric from this source alone, or use field for a raw comparison.'));
        const {metric, ...rest}=rule;
        if(match.factor===-1){
          if(typeof rule.value!=='number')return fail(invalid('metric_literal',path+'.value','a literal number',
            'Use a literal for a reversed metric. For a variable, use the raw field and its signed threshold.'));
          rest.value=-rule.value||0;
          if(rule.op==='gt')rest.op='lt';
          else if(rule.op==='lt')rest.op='gt';
        }
        return {...rest,field:match.field};
      });
    }
    return result;
  });
  return {...declaration,from};
}
