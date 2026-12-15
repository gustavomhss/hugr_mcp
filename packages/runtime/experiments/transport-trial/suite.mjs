import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'
export const hash=value=>createHash('sha256').update(value).digest('hex')
const routes=[['vault','archive','graph'],['graph','store','vault']]
export const tools={vault:'read_text_file',archive:'git_show',graph:'open_nodes',store:'read_query'}
export function suite({id,roles,cases,profiles,encode,keys,collision}){
  assert.equal(roles.length,3)
  assert.equal(cases.length,6)
  for(const t of cases)assert(t.answer.decisions.length>=4)
  assert.equal(new Set(profiles.flat(2)).size,12)
  for(const [j,role] of roles.entries()){
    assert.equal(keys[j].length,3)
    assert(keys[j].some(key=>key.length>=2))
    const token=(r,k)=>JSON.stringify(k.map(f=>{
      assert((typeof r[f]==='string'&&r[f].length)||Number.isSafeInteger(r[f]))
      return r[f]
    }))
    for(const c of cases)for(const k of keys[j]){
      const rows=c.sources[role]
      assert.equal(new Set(rows.map(row=>token(row,k))).size,rows.length)
    }
    for(const n of [0,1,2]){
      const extra=collision(j,n)
      for(const [m,k] of keys[j].entries())
        assert.equal(cases[0].sources[role].some(r=>token(r,k)===token(extra,k)),n===m)
    }
  }
  const entries=[],tests=[]
  for(const pair of ['000','001','010','011','100','101','110','111']){
    function add(kind,n,r=-1){
      const which=tests.length
      const {input,sources,answer}=cases[n]
      const org='Group-Σ', snapshot='cut-'+which
      const request={contract:id,org,snapshot,input}
      const calls=[]
      for(const [j,role] of roles.entries()){
        const e=Number(pair[j]),server=routes[e][j]
        const [profile,other]=profiles[e][j]
        function addSource(profile,scope={},mode='normal'){
          const ref='x'+entries.length
          const meta={server,contract:id,profile,snapshot,org,...scope}
          const rows=sources[role].map((row,k)=>encode(e,j,structuredClone(row),k===0&&mode==='invalid'))
          if(mode.startsWith('key'))rows.push(encode(e,j,collision(j,Number(mode.at(-1)))))
          const body={org:meta.org,snapshot:meta.snapshot,profile,complete:true,rows}
          if(mode==='duplicate')rows.push(rows[0])
          if(mode==='partial')body.complete=false
          if(mode==='scope')body.org+=' '
          if(mode==='snapshot')body.snapshot+=' '
          if(mode==='profile')body.profile=other
          meta.sha256=hash(JSON.stringify(body))
          if(mode==='omission')rows.shift()
          if(mode==='pin')meta.sha256='bad'
          entries.push({ref,text:JSON.stringify(body),meta})
          return entries.length-1
        }
        addSource(profile,{org:org+' '})
        addSource(profile,{contract:id+'0'})
        if(which%2)addSource(other)
        if(j!==r||kind!=='missing')calls.push(addSource(profile,{},j===r?kind:'normal'))
        if(!(which%2))addSource(other)
        if(j===r&&kind==='tie')addSource(profile)
        if(j===r&&kind==='unknown')addSource('other-'+j)
      }
      const valid=kind==='valid'
      const reject=['missing','tie','unknown','pin','version','input'].includes(kind)
      if(kind==='input')request.input=null
      if(kind==='version')request.contract=id+'9'
      tests.push({id:id+'.'+which,request,kind,pair,r,n,
        expected:valid?{sources,answer}:{refused:true},calls:reject?[]:valid?calls:calls.slice(0,r+1)})
    }
    cases.forEach((_,n)=>add('valid',n))
    add('input',0)
    add('version',0)
    for(const j of [0,1,2]){
      assert(cases[0].sources[roles[j]].length)
      for(const kind of ['missing','tie','unknown','pin','invalid','duplicate','key0','key1','key2','partial',
        'scope','snapshot','profile','omission'])add(kind,0,j)
    }
  }
  return {tests,entries}
}
