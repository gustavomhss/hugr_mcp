import {createHash} from 'node:crypto';
import {existsSync,readFileSync} from 'node:fs';
import {isDeepStrictEqual as same} from 'node:util';
import {pathToFileURL} from 'node:url';
import {artifact,arms} from '../score.mjs';
import {runGuest} from '../guest.mjs';
import {collect} from '../product.mjs';
import {batch,expected,months,variants} from './months.mjs';
import {connect} from './boundary.mjs';

export const hash=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
const patch=(arm,id,ext='js')=>{
  const url=new URL('./patches/'+arm+'-'+id+'.'+ext,import.meta.url);
  if(existsSync(url))return readFileSync(url,'utf8');
};
export function revision(arm,version){
  const old=artifact(arm,'review');
  const steps=[...version>=4?['apr']:[],...version>=0&&arm.startsWith('luna')?['base']:[]];
  const bridge=version>=5?'may':version>=2?'feb':null;
  const script=steps.length?patch(arm,steps[0]):old.script;
  const adapter=bridge?patch(arm,bridge):undefined;
  if(!script||bridge&&!adapter)throw Error('missing submission: '+arm+' version '+version);
  const query=steps.map(step=>patch(arm,step,'json')).find(Boolean);
  return {script,adapter,query:query?JSON.parse(query):old.query};
}

export async function evaluate(input,source,pins){
  const {policy,stores}=input,reference=expected(input);
  const result={hash:hash(source),expected:reference};
  let link;
  try{
    link=await connect(stores,source.adapter);
    const {channels}=link;
    if(source.query){
      const key=hash(source.query);
      const prepared=await collect(stores,source.query,pins.get(key),s=>channels[stores.indexOf(s)]);
      pins.set(key,prepared.pin);
      result.digest=prepared.pin.digest;
      result.report=(await runGuest(source.script,prepared.records,policy)).report;
    }else{
      const raw=await runGuest(source.script,stores.map(s=>s.host),policy,stores,channels);
      result.report=raw.report;
    }
  }catch(e){result.error=String(e.message).slice(0,140);}
  finally{link?.dispose();}
  const events=link?.channels.flatMap(c=>c.calls)??[];
  result.reads=events.length;
  result.retries=events.filter(e=>e.attempt>1).length;
  result.faults=events.filter(e=>e.status!==200).length;
  result.invalid=link?.channels.flatMap(c=>c.violations)??[];
  result.exact=same(reference,result.report)&&!result.invalid.length;
  result.decision=reference.decision===result.report?.decision;
  result.falseClear=result.report?.decision==='clear'&&reference.decision!=='clear';
  result.missedHold=reference.decision==='hold'&&!result.decision;
  result.coverage=same(result.report?.unknown,reference.unknown);
  return result;
}

export async function timeline(arm){
  const pins=new Map(),entries=[];
  for(const m of months.keys()){
    for(const variant of variants){
      const input=batch(m,variant);
      const versions={frozen:-1,incoming:m-1,maintained:m};
      if(!m)versions.legacy=6;
      const entry={month:months[m],variant,runs:{},views:{}};
      for(const [view,v] of Object.entries(versions)){
        const source=revision(arm,v),id=hash(source);
        entry.views[view]=id;
        entry.runs[id]??=await evaluate(input,source,pins);
      }
      entries.push(entry);
    }
    if(process.env.MONTH_PROGRESS)console.error(arm,months[m],totals(entries,'maintained',months[m]).exact);
  }
  return entries;
}

export function totals(entries,view,month){
  const results=entries.filter(e=>month?e.month===month:e.month!=='baseline').map(e=>e.runs[e.views[view]]);
  const count=key=>results.reduce((sum,r)=>sum+Number(r[key]),0);
  return {n:results.length,exact:count('exact'),decision:count('decision'),coverage:count('coverage'),
    falseClear:count('falseClear'),missedHold:count('missedHold'),reads:count('reads'),retries:count('retries'),
    errors:results.filter(r=>r.error).length};
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
  const arm=process.argv[2];
  if(!arms.includes(arm))throw Error('expected arm');
  const entries=await timeline(arm);
  console.log(JSON.stringify(entries));
  for(const view of ['frozen','incoming','maintained'])console.error(arm,view,totals(entries,view));
}
