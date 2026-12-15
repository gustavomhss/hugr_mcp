// The question and independent constraints belong to the local host. A
// client revising its own plan cannot replace them with a weaker contract.
import {z} from 'zod';
import {filterIssues,filterExpectations} from './filter-intent.mjs';
import {joinIssues,keyExpectations} from './join-intent.mjs';

const spec=z.strictObject({
  question:z.string().trim().min(1).max(16384).optional(),
  filters:filterExpectations.optional(),
  keys:keyExpectations.optional(),
});

export function semanticReview(saved,raw){
  if(saved.intent.operation!=='compose')throw TypeError('expected_composition');
  const intent=spec.parse(raw);
  const filters=filterIssues(saved,intent),keys=joinIssues(saved,intent);
  const conflicts=[...filters.filter(()=>intent.filters!==undefined),
    ...keys.filter(i=>i.code==='invalid_join_expectation'||i.code==='join_key_mismatch')];
  const all=[...new Set([...conflicts,...filters,...keys])];
  return {digest:saved.digest,blocked:conflicts.length>0,issues:all.slice(0,16),
    ...all.length>16?{truncated:true}:{}};
}
