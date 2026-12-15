// Paired saved-plan tasks. Reuse the previously submitted declaration,
// with a one-row page size. No agent-supplied provider configuration.
import { pathToFileURL } from 'node:url';
import { museRequest } from './authoring-trial.mjs';
import { fixture } from './authoring.mjs';
import { questions } from './routing-trial.mjs';
import { evaluateSaved } from './saved-trial.mjs';
import receipts from './skill-receipts.json' with {type:'json'};

const question=id=>questions.find(row=>row[0]===id)[1];
const counts='Return just a JSON object with keys count (number or null), gaps (array of gap codes).';
const tasks={
  rows:{change:'shift',prompt:question('rows'),
    format:'Return just a JSON object with keys samples (object mapping route to sample count), monitorMinutes (number).',
    expected:{samples:{gift:7,login:9},monitorMinutes:2},
    path:[{sampleFloor:6,matched:2},{returned:1,more:true},{returned:1,more:false}]},
  gap:{change:'baseline',prompt:question('gap'),format:counts,
    expected:{count:null,gaps:['exp.guard_failed']},path:[{sampleFloor:7,matched:null}]},
  empty:{change:'shift',prompt:question('gap').replace('sampleFloor 7','sampleFloor 9'),format:counts,
    expected:{count:0,gaps:[]},path:[{sampleFloor:9,matched:0}]},
};
export async function transfer(request,id,withSkill) {
  const {change,prompt,format,expected,path}=tasks[id];
  const {host,deps,requests}=fixture(change);
  const query={...receipts.compose.actions[1].run,limit:1};
  const task=prompt+' Synthetic data. Use one tool call per turn. '+format;
  const result=await evaluateSaved(request,{host,query,task,expected,path,reads:3,deps,withSkill});
  return {id,withSkill,...result,reads:requests.length};
}
if (process.argv[1] && pathToFileURL(process.argv[1]).href===import.meta.url) {
  for (const id of Object.keys(tasks)) for (const withSkill of [false,true]) {
    const {request,usage}=museRequest(true);
    console.log(JSON.stringify({...await transfer(request,id,withSkill),usage}));
  }
}
