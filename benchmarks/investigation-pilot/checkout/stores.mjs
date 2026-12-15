import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';
import {stores} from './cases.mjs';
import {lines,input,score} from './evaluate.mjs';
import {save,queryResults} from './pilot.mjs';
import {ask,answerPrompt,digest} from './model.mjs';
import plan from './saved.json' with {type:'json'};
import {oracle} from './oracle.mjs';

export async function batch(captures) {
  assert.deepEqual(captures.map(c=>c.id),stores);
  const saved=save(plan);
  const vendor={},pilot={},truth={};
  let calls=0;
  for(const c of captures) {
    const {e,raw}=input(c);
    vendor[c.id]=raw;
    pilot[c.id]=await queryResults(e,saved);
    calls+=1+pilot[c.id].pages.length;
    truth[c.id]=oracle(e);
  }
  const prompt=arm=>answerPrompt(arm,input(captures[0]).e.scope,arm==='official'?vendor:pilot)+
    '\nApply the entire policy separately to each of these four stores. Scope is identical but IDs are local to each store. Return a single JSON object mapping north, south, east, west to their own full answer objects. No cross-store totals.';
  return {prompt,truth,calls};
}
export function grade(value,truth) {
  const byStore=Object.fromEntries(stores.map(id=>[id,score(value?.[id],truth[id])]));
  return {exact:Object.keys(value??{}).length===4&&Object.values(byStore).every(x=>x.exact),byStore};
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url) {
  const captures=lines(process.argv[2]);
  const {prompt,truth,calls}=await batch(captures);
  console.log(JSON.stringify({truth,calls,rawHash:digest(captures)}));
  await Promise.all(['official','guided','plain'].map(async arm=>{
    try {
      const receipt=await ask(prompt(arm));
      console.log(JSON.stringify({arm,...receipt,score:grade(receipt.value,truth)}));
    } catch(e) {console.error(arm,e.message);process.exitCode=1;}
  }));
}
