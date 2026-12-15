import assert from 'node:assert/strict';
import {author,execute,assess} from './trial.mjs';
import {pageName} from './session.mjs';

export async function restore(c,guided,preparation) {
  const queue=preparation.trials.slice();
  const result=await author(c,guided,async()=>{
    const trial=queue.shift();
    return {done_reason:trial.finish,message:{content:trial.text}};
  },preparation.fieldContext);
  const {saved,...recorded}=result;
  const {usage,fieldContext,...expected}=preparation;
  assert.deepEqual(recorded,expected);
  assert.equal(queue.length,0);
  assert.equal(usage.length,preparation.trials.length);
  return {saved};
}

export async function verify(c,check,receipt) {
  const guided=receipt.arm==='guided';
  const {saved}=await restore(c,guided,receipt.preparation);
  if(!saved) {
    assert.equal(receipt.pass,false);
    assert.equal(receipt.execution,undefined);
    return;
  }
  const {usage,...details}=receipt.execution;
  const queue=details.calls.slice();
  const execution=await execute(c,guided,saved,async(_messages,_tools,pageArgs)=>{
    const a=queue.shift();
    if(!a) return {done_reason:details.error==='length'?'length':'stop',
      message:{tool_calls:[],content:details.text??JSON.stringify(details.answer)}};
    const args=a.name===pageName?(a.bound?pageArgs():{cursor:'invalid'}):a.args;
    return {done_reason:'stop',message:{tool_calls:[{function:{name:a.name,arguments:args}}]}};
  });
  assert.deepEqual(execution.details,details);
  assert.equal(queue.length,0);
  const score=await assess(c,check,saved,execution);
  assert.deepEqual(score,receipt.score);
  assert.equal(score.pass,receipt.pass);
}
