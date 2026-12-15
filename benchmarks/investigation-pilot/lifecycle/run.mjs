import * as fourth from './fourth/cases.mjs';
import {problems as third} from './third/cases.mjs';
import {inspect,reconsider} from './third/review.mjs';
import {problems} from './second/cases.mjs';
import assert from 'node:assert/strict';
import {existsSync,readFileSync,mkdirSync,writeFileSync} from 'node:fs';
import {setTimeout as delay} from 'node:timers/promises';
import {pathToFileURL} from 'node:url';
import {museRequest} from '../authoring-trial.mjs';
import {stories,stages,change} from './world.mjs';
import {authorPrompt,decisionPrompt} from './contract.mjs';
import {artifact,execute,issue} from './engine.mjs';
import {hash} from '../blind/session.mjs';

const arms=['hugr','js'];
export function repair(prompt,last){
  return prompt+'\nA tentativa abaixo foi rejeitada. Corrija uma vez e responda com o artefato inteiro.\n'+last.text+'\nErro: '+last.error;
}
export async function phase(arm,id,i,prior,ask,full=false){
  const r={arm,id,stage:stages[i],prior:prior?.digest??null,attempts:[]};
  let current=prior,result;
  if(change(i)){
    const prompt=authorPrompt(arm,id,i,prior?.text,full);
    for(let n=0;n<2;n++){
      const first=r.attempts[0];
      const attempt=await ask(!n?prompt:first.review?reconsider(prompt,first):repair(prompt,first));
      r.attempts.push(attempt);
      try{
        if(attempt.usage.finish!=='stop')throw Error('incomplete_generation');
        const text=artifact(arm,attempt.text);
        result=await execute(arm,id,i,'visible',text);
        if(fourth.problems.includes(id)||third.includes(id)){
          const review=inspect(arm,id,i,result);
          if(review){
            attempt.review=review;
            if(!n){result=undefined;continue;}
          }
        }
        current={text,digest:result.digest,...result.saved?{pin:result.saved}:{}};
        break;
      }catch(e){result=undefined;attempt.error=issue(e,id);}
    }
  }else if(prior){
    try{result=await execute(arm,id,i,'visible',prior.text,prior.pin);}
    catch(e){r.error=issue(e,id);}
  }else r.error='no_previous_artifact';
  if(result){
    if(result.digest!==current.digest)throw Error('changed_on_reuse');
    const {saved,...evidence}=result;
    r.result=evidence;
    r.answer=await ask(decisionPrompt(id,i,evidence.output));
  }
  return {r,current};
}

if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
  const dir=process.argv[2];
  const suite=process.argv.includes('--fourth')?fourth.problems:process.argv.includes('--third')?third:process.argv.includes('--second')?problems:stories;
  const resume=process.argv.includes('--resume');
  if(!resume)mkdirSync(dir);
  const previous=new Map();
  let last=0;
  for(const [i,stage] of stages.entries())for(const [j,id] of suite.entries()){
    const offset=(i+j)%3;
    const rotated=[...fourth.arms.slice(offset),...fourth.arms.slice(0,offset)];
    for(const arm of suite===fourth.problems?rotated:(i+j)%2?arms.toReversed():arms){
      const key=arm+'-'+id;
      const path=dir+'/'+key+'-'+stage+'.json';
      const previousReceipt=resume&&existsSync(path)?JSON.parse(readFileSync(path,'utf8')):null;
      const complete=previousReceipt?.stage===stage;
      const saved=previousReceipt?(previousReceipt.inProgress??[
        ...previousReceipt.attempts,...previousReceipt.answer?[previousReceipt.answer]:[],
      ]):[];
      const calls=[];
      const ask=async prompt=>{
        if(calls.length<saved.length){
          const turn=structuredClone(saved[calls.length]);
          assert.equal(turn.promptHash,hash(prompt));
          delete turn.error;
          delete turn.review;
          calls.push(turn);
          return turn;
        }
        assert.ok(!complete,'replay requested another completion');
        const {request,usage}=museRequest(false,8192);
        await delay(Math.max(0,3200-(Date.now()-last)));
        last=Date.now();
        const reply=await request([{role:'user',content:prompt}],[]);
        const turn={promptHash:hash(prompt),text:reply.message.content,usage:usage[0]};
        calls.push(turn);
        writeFileSync(path,JSON.stringify({inProgress:calls},null,2)+'\n');
        return turn;
      };
      const {current,r}=await phase(arm,id,i,previous.get(key),ask,suite!==stories||process.argv.includes('--full'));
      assert.ok(calls.length>=saved.length);
      previous.set(key,current);
      if(complete){
        assert.deepEqual(r,previousReceipt);
        continue;
      }
      writeFileSync(path,JSON.stringify(r,null,2)+'\n');
      console.log(arm,id,stage,r.attempts.length,r.result?.output.status??r.error??'invalid');
    }
  }
}
