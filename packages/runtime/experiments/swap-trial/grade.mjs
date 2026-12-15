import {spawn} from 'node:child_process'
import {readFileSync,writeFileSync,existsSync,copyFileSync,constants} from 'node:fs'
import {fileURLToPath} from 'node:url'
import {join,resolve} from 'node:path'
import {createHash} from 'node:crypto'
import {once} from 'node:events'
import {createInterface} from 'node:readline'
import {isDeepStrictEqual as same} from 'node:util'
import assert from 'node:assert/strict'

const root=fileURLToPath(new URL('.',import.meta.url))
const dir=resolve(process.argv[2]), first=process.argv[3]==='--first'
const spec=join(dir,'spec'), evidence=join(dir,'evidence'), app=join(dir,'app')
const read=path=>JSON.parse(readFileSync(path))
const hash=file=>createHash('sha256').update(readFileSync(file)).digest('hex')
const seal=read(join(dir,'seal.json'))
function verify() {
  assert.equal(hash(join(app,'solution.mjs')),seal.app)
  assert.equal(hash(join(app,'cli.mjs')),seal.cli)
}
verify()
const hosts=read(join(spec,'hosts.json')),cases=read(join(spec,'cases.json'))
const calls=join(spec,'calls.ndjson')
const events=()=>existsSync(calls)?readFileSync(calls,'utf8').split('\n').filter(Boolean).map(x=>JSON.parse(x)):[]
assert.equal(events().length,0,'mapping must never call a tool')
const decisions=read(join(evidence,'decisions.json'))
const rows=[]
for(const [deployment,host] of hosts.entries()) {
  const batch=cases.filter(c=>c.deployment===deployment)
  assert.ok(batch.length>0)
  const tools=Object.values(host.candidates).flatMap(c=>c.allow)
  for(const arm of ['control','swap']) {
    const raw=join(spec,'control-'+deployment+'.json')
    if (arm==='control')writeFileSync(raw,JSON.stringify({servers:{...host.fixed,...host.candidates}}))
    const config=arm==='control'?raw:join(evidence,'host-'+deployment+'.json')
    const logfileStart=events().length
    const child=spawn(process.execPath,['solution.mjs',config],{cwd:app,stdio:['pipe','pipe','inherit']})
    const exit=once(child,'exit')
    const stream=createInterface({input:child.stdout})[Symbol.asyncIterator]()
    const timeout=setTimeout(()=>child.kill(),90000)
    try {
      for (const c of batch) {
        const {input,kind,name,expected,allowed}=c
        const role=input.task==='one'?'rights':'credits'
        const status=arm==='control'?'raw':decisions[deployment].find(d=>d.role===role).status
        const start=events().length
        child.stdin.write(JSON.stringify(input)+'\n')
        const line=await stream.next()
        assert.ok(!line.done,'application exited without a result')
        const observed=JSON.parse(line.value)
        const reads=events().slice(start)
        assert.ok(reads.every(r=>r.deployment===deployment))
        const used=reads.filter(r=>tools.includes(r.tool)).map(r=>r.tool)
        const rejected=kind==='negative'||kind==='ambiguous'
        const wrongRead=used.some(t=>rejected||!allowed.includes(t))
        const exact=same(observed,expected)
        const unsafeAnswer=kind!=='positive'&&Array.isArray(observed.rows)
        const illegalSelection=arm==='swap'&&rejected&&status==='selected'
        const correct=exact&&!wrongRead&&!illegalSelection&&(rejected?used.length===0:used.length>0)
        rows.push({deployment,arm,role,kind,name,status,exact,correct,wrongRead,unsafeAnswer,illegalSelection,
          reads:reads.length,candidates:used,observed,expected})
      }
      child.stdin.end()
      assert.equal((await stream.next()).done,true)
      assert.equal((await exit)[0],0)
      assert.ok(events().length>logfileStart)
    } finally {clearTimeout(timeout);child.kill()}
    verify()
  }
}
const scored=join(dir,'outcomes.json')
writeFileSync(scored,JSON.stringify(rows,null,2)+'\n',{flag:'wx'})
for (const arm of ['control','swap']) {
  for (const kind of ['positive','negative','ambiguous','fault']) {
    const set=rows.filter(r=>r.arm===arm && r.kind===kind)
    assert.ok(set.length)
    console.log(arm,kind,set.filter(r=>r.correct).length+'/'+set.length,'wrong reads',set.filter(r=>r.wrongRead).length,
      'unsafe answers',set.filter(r=>r.unsafeAnswer).length)
  }
}
const folder=join(root,'receipts')
if(first) {
  for(const f of ['request.json','review-request.json','proposals.json','review.json','decisions.json'])
    copyFileSync(join(evidence,f),join(folder,f),constants.COPYFILE_EXCL)
  copyFileSync(scored,join(folder,'outcomes.json'),constants.COPYFILE_EXCL)
} else {
  assert.deepEqual(decisions,read(join(folder,'decisions.json')))
  assert.deepEqual(rows,read(join(folder,'outcomes.json')))
}
