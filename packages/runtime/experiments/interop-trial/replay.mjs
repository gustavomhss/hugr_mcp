import {execFileSync} from 'node:child_process'
import {copyFileSync,cpSync,mkdirSync,readFileSync,writeFileSync,constants} from 'node:fs'
import {join,resolve} from 'node:path'
import {fileURLToPath} from 'node:url'
import assert from 'node:assert/strict'

const root=fileURLToPath(new URL('.',import.meta.url))
const dir=resolve(process.argv[2])
const first=process.argv[3]==='--first'
const bin=join(dir,'build')
const node=process.execPath
const run=(...args)=>execFileSync(node,args,{stdio:'inherit'})
function install(folder,src,offline=false) {
  mkdirSync(folder,{recursive:true})
  for(const f of ['package.json','package-lock.json']) copyFileSync(join(src,f),join(folder,f))
  execFileSync('npm',['ci','--omit=dev','--ignore-scripts','--no-fund','--no-audit',...(offline?['--offline']:[])],
    {cwd:folder,stdio:'inherit'})
}
const setter=join(dir,'setter')
const consumer=join(root,'../author-sdk/consumer')
const arms=['direct','via']
if (process.argv[3]!=='--first') {
  run(join(root,'../interop/build.mjs'),bin)
  run(join(root,'../interop/test.mjs'),bin)
  const files=join(dir,'files')
  install(files,join(root,'files'))
  run(join(root,'existing.mjs'),bin,files)
  install(setter,consumer)
  cpSync(join(root,'setter'),setter,{recursive:true})
  install(join(dir,'direct'),consumer,true)
  mkdirSync(join(dir,'via'))
  copyFileSync(join(bin,'cli.mjs'),join(dir,'via','cli.mjs'))
}
if (process.argv[3]==='--prepare') process.exit(0)
for (const f of ['judge.mjs','task.md','provider.mjs']) {
  assert.deepEqual(readFileSync(join(setter,f)),readFileSync(join(root,'setter',f)))
}
const results={}
for (const arm of arms) {
  const app=join(dir,arm)
  copyFileSync(join(root,'submissions',arm,'solution.mjs'),join(app,'solution.mjs'))
  const env=Object.fromEntries(['PATH','HOME','TMPDIR','LANG','SystemRoot'].filter(k=>process.env[k]).map(k=>[k,process.env[k]]))
  const answer=execFileSync(node,[join(setter,'judge.mjs'),app],{cwd:setter,env,encoding:'utf8',timeout:510000,maxBuffer:16777216})
  const rows=JSON.parse(answer)
  assert.ok(Array.isArray(rows)&&rows.length===44)
  for (const r of rows) assert.ok(typeof r.ok==='boolean'&&r.deployment&&r.name&&['one','two'].includes(r.task))
  results[arm]=rows
  writeFileSync(join(dir,arm+'.json'),JSON.stringify(rows,null,2)+'\n',{flag:'wx'})
  console.log(arm, rows.filter(r=>r.ok).length, '/', rows.length, rows.filter(r=>!r.ok).map(r=>r.name))
}
const verdict=rows=>rows.map(({task,deployment,name,kind,ok})=>({task,deployment,name,kind,ok}))
const ids=rows=>rows.map(({task,deployment,name,kind})=>JSON.stringify([task,deployment,name,kind]))
assert.deepEqual(ids(results.direct),ids(results.via))
assert.equal(new Set(ids(results.direct)).size,results.direct.length)
for (const arm of Object.keys(results)) {
  const file=join(root,'receipts',arm+'.json')
  if (first) copyFileSync(join(dir,arm+'.json'),file,constants.COPYFILE_EXCL)
  else assert.deepEqual(verdict(results[arm]),verdict(JSON.parse(readFileSync(file))))
}
