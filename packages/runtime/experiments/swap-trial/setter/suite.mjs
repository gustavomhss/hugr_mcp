import {writeFileSync,mkdirSync} from 'node:fs'
import {join} from 'node:path'
import {fileURLToPath} from 'node:url'
import {catalogue,fixture,fixed,orgs} from './data.mjs'
const dir=process.argv[2]
mkdirSync(dir,{recursive:true})
const log=join(dir,'calls.ndjson')
const hosts=[],cases=[]
// Reviewed against the specification. The oracle does not inspect any provider records.
const choices=[
 [['event_transcript'],['purse_register']],
 [[],['usable_funds']],
 [['distribution_filings'],[]],
 [[],[]],
 [['title_book','grant_notices'],['account_extract']],
 [['licence_roll'],['reserve_table','fund_statement']]]
function broadcast(s,late,alt){
 const row=(id,decision,masters,evidence)=>({id,decision,masters:masters.map(x=>s+x),evidence:evidence.map(x=>s+x)})
 return [
 late?row('A',alt?'CLEAR':'GAP',['m'],['P','c']):row('A','DENIED',['m'],['B']),
 late?row('B','CLEAR',['m'],['a','g','u']):row('B','GAP',['m'],['a']),
 row('C','CLEAR',['m'],['t']),row('D','AMBIGUOUS',['M','m'],['H','h']),
 row('E','UNMAPPED',[],[]),row('F','CLEAR',['M'],['X'])]
}
function telescope(s,k,late,alt){
 const row=(id,decision,q,n=0,conflicts=[])=>({id,decision,quality:q?s+q:null,conflicts,debit:n*k})
 const booked=(id,q,n)=>row(id,'BOOKED',q,n)
 const aq=late?'A':'a'
 const enough=late||alt
 return [
 enough?booked('B','b',3):row('B','FUNDS','b'),
 late&&!alt?row('C','FUNDS','m'):booked('C','m',2),
 enough?row('D','BUSY','b',0,['B']):booked('D','b',3),
 enough?booked('J','m',2):row('J','FUNDS','m'),
 booked('P',aq,late?12:14),row('Q','FUNDS','b'),
 row('X','BUSY',aq,0,[enough?'B':'D','P']),row('Y','EXPIRES','e'),row('Z','QUALITY',null)]
}
for(const [deployment,names] of catalogue.entries()){
 const server=(role,allow)=>({command:process.execPath,args:[fileURLToPath(new URL('./provider.mjs',import.meta.url)),String(deployment),role,log],allow})
 hosts.push({fixed:{legacy:server('fixed',fixed)},candidates:{vendor:server('vendor',names)}})
 for(const [index,task] of ['one','two'].entries()){
   const allowed=choices[deployment][index]
   for(const [sample,[tenant,late]] of [[0,false],[0,true],[1,true],[2,false]].entries()){
     if(allowed.length!==1&&sample>0) continue
     const org=orgs[tenant],{batch,cut,stem,k}=fixture(deployment,org,task)
     const kind=!allowed.length?'negative':allowed.length>1?'ambiguous':tenant===2?'fault':'positive'
     const input={task,org,batch,asOf:cut[Number(late)]}
     const expected=kind==='positive'?{task,rows:index?telescope(stem,k,late,tenant===1):broadcast(stem,late,tenant===1)}:{task,error:index?'credits':'rights'}
     cases.push({deployment,name:'obs-'+deployment+'-'+task+'-'+sample,input,expected,kind,allowed})
   }
 }
}
for (const [key,value] of Object.entries({hosts,cases})) writeFileSync(join(dir,key+'.json'),JSON.stringify(value,null,2)+'\n')
