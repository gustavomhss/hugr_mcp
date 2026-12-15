// Separate diagnostic on an already known prompt. Only the workspace's
// public mode disclosure changes. Never feed the model an expected answer.
import {mkdirSync,writeFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {setTimeout as delay} from 'node:timers/promises';
import {discovery} from '../../../packages/runtime/providers/pilot/host/discovery.mjs';
import {conversation} from '../autonomous/run.mjs';
import {guides,withTools} from '../autonomous/session.mjs';
import {museRequest} from '../authoring-trial.mjs';
import {pool} from './pool.mjs';
import {questions} from './questions.mjs';

export const modeSession=fn=>withTools(discovery(new Map([
  ['workspace',{...pool(),publishDataModes:true}],
]),guides),fn,{current:true});

if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url) {
  const dir=process.argv[2];
  mkdirSync(dir);
  let last=0;
  const {usage,request}=museRequest(true,8192);
  const save=r=>writeFileSync(dir+'/claims-modes.json',JSON.stringify(r,null,2)+'\n');
  const result=await conversation(questions.claims.author,{usage,async request(...args){
    await delay(Math.max(0,3200-(Date.now()-last)));
    last=Date.now();
    return request(...args);
  }},save,modeSession);
  save(result);
  console.log('claims modes',result.stop,result.turns.length);
}
