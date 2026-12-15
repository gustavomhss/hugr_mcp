// Separate known-case diagnostic. Keep the first pinned plan in every blind
// run. Reopen the model's rejected second proposal unchanged in a new session.
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {setTimeout as delay} from 'node:timers/promises';
import {museRequest} from '../authoring-trial.mjs';
import {questions,tie} from './questions.mjs';
import {attempt,session} from './run.mjs';

export const simulation=mode=>'É uma simulação com dados sintéticos. '+(mode==='tie'?tie:questions.pulse[mode]);
export async function proposals(read) {
  const library=[];
  for(const id of Object.keys(questions)) {
    const calls=read(id).turns.flatMap(t=>t.calls).filter(c=>c.name==='save_query');
    const proposal=id==='pulse'?calls.find(c=>c.data?.error==='already_saved'):calls.find(c=>c.data?.saved);
    if(!proposal) continue;
    await session('author',[],async({call,author})=>{
      const reply=await call(proposal.name,proposal.args);
      if(!reply.saved) throw Error('unavailable_proposal');
      library.push(author.accepted.saved);
    });
  }
  return library;
}

if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url) {
  const [base,dir]=process.argv.slice(2);
  const library=await proposals(id=>JSON.parse(readFileSync(base+'/'+id+'-author.json','utf8')));
  mkdirSync(dir);
  let last=0;
  for(const mode of ['clean','shift','tie']) {
    const {request,usage}=museRequest(true,8192);
    const save=r=>writeFileSync(dir+'/simulation-'+mode+'.json',JSON.stringify(r,null,2)+'\n');
    const {result}=await attempt(simulation(mode),mode,library,{usage,async request(...args){
      await delay(Math.max(0,3200-(Date.now()-last)));
      last=Date.now();
      return request(...args);
    }},save);
    save(result);
    console.log(mode,result.stop,result.turns.length);
  }
}
