import {cases} from './setter.mjs'
import {createHash} from 'node:crypto'
export const hash=x=>createHash('sha256').update(x).digest('hex')
export const tools={vault:'read_text_file',archive:'git_show',graph:'open_nodes',store:'read_query'}
export const trials=[], entries=[]
function publish(c,server,role,coverage,change) {
  const {input:{org},snapshot}=c
  const records=c.right.map(r=> {
    if (role==='credits') return {who:r.team,milli:String(BigInt(r.credits)*1000n)}
    const a=[r.contract,r.revision,Date.parse(r.published),{ALLOW:1,DENY:-1,VOID:0}[r.effect]]
    return r.effect==='VOID'?a:[...a,r.id,r.master,r.market,Date.parse(r.start),Date.parse(r.end)]
  })
  const body={org,snapshot,role,complete:true,records}
  const original=JSON.stringify(body)
  change?.(body)
  const text=JSON.stringify(body)
  const ref='k'+entries.length
  entries.push({ref,text,meta:{org,snapshot,role,server,coverage,sha256:hash(change===omit?original:text)}})
  return ref
}
function omit(x){x.records.pop()}
const faults=[omit,x=>{x.complete=false},x=>{x.org+='X'},x=>{x.records.push(x.records[0])},
  x=>{x.records[0][2]++},x=>{x.records[0].milli='1001'}]
function add(i,server,kind,change) {
  const c=structuredClone(cases[i])
  const n=trials.length
  c.input.batch='d'+n
  c.snapshot+='-'+server+'-'+kind+(change?faults.indexOf(change):'')
  const role=i<4?'rights':'credits'
  const full=i<4?'all-revisions':'opening-net'
  const alt=Object.keys(tools)[(Object.keys(tools).indexOf(server)+1)%4]
  const decoy=()=>publish(c,alt,role,i<4?'active-only':'gross')
  if(n%2)decoy()
  const ref=kind==='negative'?null:publish(c,server,role,full,change)
  if(!(n%2))decoy()
  if(kind==='ambiguous')publish(c,alt,role,full)
  if(kind!=='positive')c.expected={task:c.input.task,error:role}
  trials.push({...c,kind,ref,server,role})
}
for(const server of Object.keys(tools)) {
  cases.forEach((_,i)=>add(i,server,'positive'))
  for(const i of [0,4]) {
    add(i,server,'negative')
    add(i,server,'ambiguous')
    for(const f of [...faults.slice(0,4),faults[i===0?4:5]])add(i,server,'fault',f)
  }
}
