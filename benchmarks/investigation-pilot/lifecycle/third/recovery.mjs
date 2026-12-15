// Separate paired diagnostic on the failed *historical* creation. Both
// conditions have the same old declaration, request and empty execution.
// Only the public review messages differ. No grades are sent to the author.
import assert from 'node:assert/strict';
import {mkdirSync,writeFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {setTimeout as delay} from 'node:timers/promises';
import {museRequest} from '../../authoring-trial.mjs';
import {hash} from '../../blind/session.mjs';
import {semanticReview} from '../../../../packages/runtime/providers/pilot/host/semantic.mjs';
import {authorPrompt,decisionPrompt,fields} from '../contract.mjs';
import {artifact,execute,issue} from '../engine.mjs';
import {read} from '../evaluate.mjs';
import {brief} from '../second/prompts.mjs';
import {reconsider} from './review.mjs';

export async function recover(mode,ask){
  assert.ok(['empty','advice'].includes(mode));
  const original=read('hugr-pipeline-create',new URL('../second/sessions/',import.meta.url));
  const first=original.attempts.at(-1);
  const prompt=authorPrompt('hugr','pipeline',0,undefined,true);
  assert.equal(hash(prompt),first.promptHash);
  const run=text=>execute('hugr','pipeline',0,'visible',artifact('hugr',text));
  const before=await run(first.text);
  assert.equal(before.digest,original.result.digest);
  assert.deepEqual(before.output,{status:'reported',pages:[]});
  const question=brief('pipeline',0,fields('pipeline',0));
  const issues=mode==='advice'?semanticReview(before.saved,{question},{version:1}).issues:[];
  const edited=await ask(reconsider(prompt,{text:first.text,review:{empty:true,issues}}));
  const record={mode,prior:before.digest,issues,attempts:[edited]};
  try{
    if(edited.usage.finish!=='stop')throw Error('incomplete_generation');
    const {saved,...result}=await run(edited.text);
    record.result=result;
  }catch(e){edited.error=issue(e,'pipeline');}
  if(record.result)record.answer=await ask(decisionPrompt('pipeline',0,record.result.output));
  return record;
}

if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
  const dir=process.argv[2];
  mkdirSync(dir);
  for(const mode of ['empty','advice']){
    const path=dir+'/'+mode+'.json',calls=[];
    const record=await recover(mode,async prompt=>{
      await delay(3300);
      const {request,usage}=museRequest(false,8192);
      const reply=await request([{role:'user',content:prompt}],[]);
      const turn={promptHash:hash(prompt),text:reply.message.content,usage:usage[0]};
      calls.push(turn);
      writeFileSync(path,JSON.stringify({inProgress:calls},null,2)+'\n');
      return turn;
    });
    writeFileSync(path,JSON.stringify(record,null,2)+'\n');
    console.log(mode,record.result?.output.status??'invalid');
  }
}
