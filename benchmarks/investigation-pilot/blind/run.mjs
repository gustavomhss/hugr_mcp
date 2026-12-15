// Optional, free-model-only run. Persist each completed phase before opening
// the next session. The supplied directory must be new or from this same run.
import {mkdirSync,readFileSync,writeFileSync,existsSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {museRequest} from '../authoring-trial.mjs';
import {cases,check} from './cases.mjs';
import {author,authorPrompt,execute,assess} from './trial.mjs';
import {hash} from './session.mjs';
import {restore} from './verify.mjs';

const fieldContext=process.argv[3]==='--field-context';
if(process.argv.length!==(fieldContext?4:3)) throw Error('Supply an output directory and optional --field-context');
const dir=resolve(process.argv[2]);
mkdirSync(dir,{recursive:true});
const read=file=>JSON.parse(readFileSync(file,'utf8'));
const write=(file,data)=>writeFileSync(file,JSON.stringify(data,null,2)+'\n',{flag:'wx'});
async function run(c,guided) {
  const arm=guided?'guided':'plain';
  const stem=join(dir,c.id+'-'+arm);
  const plan=stem+'.plan.json',result=stem+'.json';
  if(existsSync(result)) return;
  let preparation,saved;
  if(existsSync(plan)) {
    preparation=read(plan);
    if(preparation.trials[0].promptHash!==hash(authorPrompt(c,guided,fieldContext))) throw Error('changed prompt');
    saved=(await restore(c,guided,preparation)).saved;
  } else {
    const {request,usage}=museRequest(false,8192);
    const {saved:query,...outcome}=await author(c,guided,request,fieldContext);
    saved=query;
    preparation={...outcome,usage,fieldContext};
    write(plan,preparation);
  }
  const receipt={id:c.id,arm,preparation};
  if(!saved) receipt.pass=false;
  else {
    const {request,usage}=museRequest(true,8192);
    const execution=await execute(c,guided,saved,request);
    receipt.execution={...execution.details,usage};
    receipt.score=await assess(c,check,saved,execution);
    receipt.pass=receipt.score.pass;
  }
  write(result,receipt);
  console.log(c.id,arm,receipt.pass?'PASS':'MISS');
}
for(const [i,c] of cases.entries()) {
  if(fieldContext&&c.operation!=='compose') continue;
  const arms=i%2?[true,false]:[false,true];
  await Promise.all(arms.map(async guided=>{
    try {await run(c,guided);}
    catch(e) {
      console.error(c.id,guided?'guided':'plain',e.name,/^OpenRouter HTTP \d+$/.test(e.message)?e.message:'incomplete run');
      process.exitCode=1;
    }
  }));
}
