import {readFileSync} from 'node:fs'
const load=f=>JSON.parse(readFileSync(new URL('./receipts/'+f+'.json',import.meta.url)))
const rows=load('outcomes')
for(const arm of ['control','swap']){
  const group=rows.filter(r=>r.arm===arm)
  for(const kind of ['positive','negative','ambiguous','fault']){
    const cases=group.filter(r=>r.kind===kind)
    const count=key=>cases.filter(r=>r[key]).length
    console.log(arm,kind,{correct:count('correct'),total:cases.length,exact:count('exact'),
      unsafeDecisions:count('unsafeAnswer'),badSelections:count('illegalSelection'),
      badReadCases:count('wrongRead'),calls:cases.reduce((n,c)=>n+c.candidates.length,0)})
  }
}
const groups=Map.groupBy(rows.filter(r=>r.arm==='swap'),r=>r.deployment+' '+r.role)
for(const [k,group] of groups) {
  console.log(k,group[0].status,group.map(r=>r.kind+(r.correct?'+':'-')).join(' '))
}
