// A second, read-free traversal only for rejected source declarations.
// Keep the original exception, never diagnose a saved plan by editing it.
import {groupIssues} from './diagnostics.mjs';
import {expandMetrics} from './shorthand.mjs';

export function diagnoseProjection(error,raw,inspect) {
  if(raw?.operation!=='compose'||Object.hasOwn(raw,'contracts')||!Array.isArray(raw.from)||raw.from.length>38)return error;
  return groupIssues(error,record=>{
    const rejected=new Set();
    const expanded=expandMetrics(raw,(failure,path)=>{
      record(failure);
      rejected.add(path);
    });
    inspect(expanded,{record,rejected});
  });
}
