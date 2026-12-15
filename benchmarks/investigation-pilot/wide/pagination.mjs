// Known-case ablation. Only the public description changes. No cursor,
// digest, answer or tool argument is supplied by this experiment.
import {readFileSync,mkdirSync,writeFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {setTimeout as delay} from 'node:timers/promises';
import {museRequest} from '../authoring-trial.mjs';
import {conversation} from '../autonomous/run.mjs';
import {session} from './run.mjs';
import {proposals,simulation} from './simulation.mjs';

export function pageSession(mode,library,fn) {
  return session(mode,library,api=>fn({
    tools:api.tools,author:api.author,
    async call(name,args) {
      const data=await api.call(name,args);
      if(data.opened) {
        const page=api.tools.find(t=>t.function.name==='smart_query_page');
        if(!page) throw Error('page_not_exposed');
        page.function.description+=' Omit cursor on the first page. Only pass a cursor copied from the previous page’s next field. Stop on null next, zero matches or an inconclusive report.';
      }
      return data;
    },
  }));
}

if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url) {
  const [base,dir]=process.argv.slice(2);
  const library=await proposals(id=>JSON.parse(readFileSync(base+'/'+id+'-author.json','utf8')));
  mkdirSync(dir);
  let last=0;
  for(const mode of ['clean','shift']) {
    const {request,usage}=museRequest(true,8192);
    const save=r=>writeFileSync(dir+'/pagination-'+mode+'.json',JSON.stringify(r,null,2)+'\n');
    const result=await conversation(simulation(mode),{usage,async request(...args){
      await delay(Math.max(0,3200-(Date.now()-last)));
      last=Date.now();
      return request(...args);
    }},save,fn=>pageSession(mode,library,fn));
    save(result);
    console.log(mode,result.stop,result.turns.length);
  }
}
