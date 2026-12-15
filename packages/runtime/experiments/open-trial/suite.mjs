import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'
export const hash=value=>createHash('sha256').update(value).digest('hex')
const routes=[['vault','archive'],['graph','store']]
export const tools={vault:'read_text_file',archive:'git_show',graph:'open_nodes',store:'read_query'}
export function suite({id,roles,cases,profiles,encode}){
  assert.equal(cases.length,6)
  assert.equal(new Set(profiles.flat(2)).size,8)
  const entries=[],tests=[]
  for(const pair of ['00','10','01','11']){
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
          if(mode==='identity'||mode==='revision'){
            const extra=structuredClone(sources[role][0])
            const evidence=Object.hasOwn(extra,'eid')?'eid':'id'
            const revision=Object.hasOwn(extra,'rev')?'rev':'version'
            if(mode==='revision')extra[evidence]='NEWCOPY9'
            else extra[revision]=[997,996,995,994,993,992].find(v=>sources[role].every(row=>row[revision]!==v))
            assert(!sources[role].some(row=>row[evidence]==='NEWCOPY9'))
            assert(extra[revision])
            rows.push(encode(e,j,extra))
          }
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
      const reject=['missing','tie','unknown','pin'].includes(kind)
      tests.push({id:id+'.'+which,request,kind,pair,r,n,
        expected:valid?{sources,answer}:{refused:true},calls:reject?[]:valid?calls:calls.slice(0,r+1)})
    }
    cases.forEach((_,n)=>add('valid',n))
    for(const j of [0,1]){
      assert(cases[0].sources[roles[j]].length)
      for(const kind of ['missing','tie','unknown','pin','invalid','duplicate','identity','revision','partial',
        'scope','snapshot','profile','omission'])add(kind,0,j)
    }
  }
  return {tests,entries}
}
