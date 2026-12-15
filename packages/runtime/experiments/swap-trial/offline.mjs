import {fileURLToPath} from 'node:url'
import {execFileSync} from 'node:child_process'
import {copyFileSync,readFileSync,writeFileSync,mkdtempSync,mkdirSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'
const root=fileURLToPath(new URL('.',import.meta.url))
const dir=mkdtempSync(join(tmpdir(),'swap-replay-'))
const spec=join(dir,'spec'), app=join(dir,'app'), out=join(dir,'evidence')
const run=(name,...args)=>execFileSync(process.execPath,[join(root,name),...args],{stdio:'inherit'})
const hash=path=>createHash('sha256').update(readFileSync(path)).digest('hex')
const bind=step=>run('gateway/bind.mjs',step,join(spec,'hosts.json'),out)
mkdirSync(app)
for (const name of ['solution.mjs','cli.mjs']) copyFileSync(join(root,'app',name),join(app,name))
const seal={app:hash(join(app,'solution.mjs')),cli:hash(join(app,'cli.mjs'))}
assert.equal(seal.app,'0da1db6853e20a8d286ba7053363a90f5837f3341fa14ad56d28147871acbf0a')
writeFileSync(join(dir,'seal.json'),JSON.stringify(seal))
run('setter/suite.mjs',spec)
for(const [step,packet,result] of [['discover','request','proposals'],['review','review-request','review']]){
  bind(step)
  assert.equal(hash(join(out,packet+'.json')),hash(join(root,'receipts',packet+'.json')))
  copyFileSync(join(root,'receipts',result+'.json'),join(out,result+'.json'))
}
bind('apply')
run('grade.mjs',dir)
console.log('Replay reproduced. Local synthetic evidence:',dir)
