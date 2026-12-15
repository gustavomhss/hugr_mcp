import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {constants,copyFileSync,cpSync,existsSync,mkdirSync,readFileSync,readdirSync,writeFileSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
import {resolve,join} from 'node:path'

const base=fileURLToPath(new URL('.',import.meta.url))
const dest=resolve(process.argv[2])
const record=process.argv[3]==='--first'
const node=process.execPath
const env=Object.fromEntries(['PATH','HOME','TMPDIR','LANG','SystemRoot'].filter(k=>process.env[k]).map(k=>[k,process.env[k]]))
const npm=(cwd,...args)=>execFileSync('npm',[...args,'--ignore-scripts','--no-audit','--no-fund'],{cwd,stdio:'inherit'})
const sdk=join(dest,'artifacts')
execFileSync(node,[join(base,'../modules/pack.mjs'),sdk],{cwd:join(base,'../modules'),stdio:'inherit'})
const archives=readdirSync(sdk).filter(f=>f.endsWith('.tgz')).map(f=>join(sdk,f))
assert.equal(archives.length,5)
const setter=join(dest,'setter')
function install(dir) {
  mkdirSync(dir)
  for (const file of ['package.json','package-lock.json'])
    copyFileSync(join(base,'../author-sdk/consumer',file),join(dir,file))
  npm(dir,'ci','--omit=dev',...(dir===setter?[]:['--offline']))
}
install(setter)
cpSync(join(base,'setter'),setter,{recursive:true})
const results={}
for (const arm of ['direct','modular']) {
  const dir=join(dest,arm)
  install(dir)
  if (arm==='modular') npm(dir,'install','--offline','--no-save',...archives)
  assert.equal(existsSync(join(dir,'node_modules/@hugr')),arm==='modular')
  for (const task of ['one','two']) {
    copyFileSync(join(base,'submissions',arm,task+'.mjs'),join(dir,task+'.mjs'))
  }
  const stdout=execFileSync(node,[join(setter,'judge.mjs'),dir],
    {cwd:setter,encoding:'utf8',env,timeout:150000,maxBuffer:8388608})
  const rows=JSON.parse(stdout)
  assert.ok(Array.isArray(rows) && rows.every(r=>['one','two'].includes(r.task) &&
    typeof r.name==='string' && typeof r.ok==='boolean'))
  assert.equal(rows.length,new Set(rows.map(r=>r.task+'/'+r.name)).size)
  for (const task of ['one','two']) {
    const group=rows.filter(r=>r.task===task)
    assert.ok(group.length>0)
    console.log(arm,task,group.filter(r=>r.ok).length,'/',group.length,
      'failures',group.filter(r=>!r.ok).map(r=>r.name))
  }
  results[arm]=rows
  writeFileSync(join(dest,arm+'.json'),JSON.stringify(rows,null,2)+'\n',{flag:'wx'})
}
const outcomes=rows=>rows.map(({task,name,ok})=>({task,name,ok}))
const ids=rows=>rows.map(({task,name})=>[task,name])
assert.deepEqual(ids(results.direct),ids(results.modular))
for (const arm of Object.keys(results)) {
  const file=join(base,'receipts',arm+'.json')
  if (record) copyFileSync(join(dest,arm+'.json'),file,constants.COPYFILE_EXCL)
  else assert.deepEqual(outcomes(results[arm]),outcomes(JSON.parse(readFileSync(file))))
}
