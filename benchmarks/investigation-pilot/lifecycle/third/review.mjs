import * as next from '../fourth/prompts.mjs';
import {semanticReview} from '../../../../packages/runtime/providers/pilot/host/semantic.mjs';
import {zeroIssues} from '../../../../packages/runtime/providers/pilot/evidence/zero.mjs';
import {brief} from './prompts.mjs';
import {fields} from '../contract.mjs';

// This path must not import controls, scoring functions or expected answers.
// Both arms learn when no rows were returned and have the same correction cap.
export function inspect(arm,id,i,result){
  const {output,saved,receipt}=result;
  const empty=output.status==='reported'&&output.pages.length===0;
  const issues=[];
  if(arm!=='js'){
    const question=(arm==='hugr'?brief:next.brief)(id,i,fields(id,i));
    issues.push(...semanticReview(saved,{question},arm==='hugr'?{version:1}:{}).issues,...zeroIssues(saved,receipt.summary));
  }
  if(!empty&&!issues.length)return;
  return {empty,issues,digest:result.digest};
}

export function reconsider(prompt,last){
  return prompt+'\nA primeira versão executou. Confira as condições e as chaves contra a pergunta. Um resultado vazio pode ser correto. Mantenha as condições solicitadas. Devolva o artefato inteiro com as correções necessárias ou o original se estiver certo.\n'+
    last.text+'\n'+JSON.stringify({empty:last.review.empty,issues:last.review.issues});
}
