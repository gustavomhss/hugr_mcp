// The question and independent constraints belong to the local host. A
// client revising its own plan cannot replace them with a weaker contract.
import {contextIssues} from './context-intent.mjs';
import {z} from 'zod';
import {filterIssues,filterExpectations} from './filter-intent.mjs';
import {joinIssues,keyExpectations} from './join-intent.mjs';

const spec=z.strictObject({
  question:z.string().trim().min(1).max(16384).optional(),
  filters:filterExpectations.optional(),
  keys:keyExpectations.optional(),
});

// Version 1 remains reproducible for the original recorded model prompts.
export function semanticReview(saved,raw,{version=2}={}){
  if(version!==1&&version!==2)throw TypeError('unknown_review_version');
  if(saved.intent.operation!=='compose')throw TypeError('expected_composition');
  const intent=spec.parse(raw);
  const filters=filterIssues(saved,intent),keys=joinIssues(saved,intent);
  const conflicts=[...filters.filter(()=>intent.filters!==undefined),
    ...keys.filter(i=>i.code==='invalid_join_expectation'||i.code==='join_key_mismatch')];
  const context=version===2?contextIssues(saved,intent):[];
  const all=[...new Set([...conflicts,...filters,...keys,...context])];
  return {digest:saved.digest,blocked:conflicts.length>0,issues:all.slice(0,16),
    ...all.length>16?{truncated:true}:{}};
}
