import {execFileSync} from 'node:child_process'
import {join,resolve} from 'node:path'
import {fileURLToPath} from 'node:url'
import {copyFileSync,mkdirSync,readFileSync,writeFileSync} from 'node:fs'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'

const root=fileURLToPath(new URL('.',import.meta.url))
const dir=resolve(process.argv[2])
const mode=process.argv[3]??'replay'
const node=process.execPath
const gateway=join(root,'../swap/bind.mjs')
const app=join(dir,'app'), spec=join(dir,'spec'), evidence=join(dir,'evidence')
const seal='0da1db6853e20a8d286ba7053363a90f5837f3341fa14ad56d28147871acbf0a'
const run=(...args)=>execFileSync(node,args,{stdio:'inherit'})
const hash=file=>createHash('sha256').update(readFileSync(file)).digest('hex')
mkdirSync(dir,{recursive:true})

if (mode==='build'||mode==='replay') {
  mkdirSync(app)
  run(join(root,'../interop/build.mjs'),app)
  copyFileSync(join(root,'../interop-trial/submissions/via/solution.mjs'),join(app,'solution.mjs'))
  writeFileSync(join(dir,'seal.json'),JSON.stringify({app:seal,cli:hash(join(app,'cli.mjs'))}))
}
const pins=JSON.parse(readFileSync(join(dir,'seal.json')))
assert.equal(hash(join(app,'solution.mjs')),seal)
assert.equal(hash(join(app,'cli.mjs')),pins.cli)
if(mode==='build')process.exit(0)
mkdirSync(spec)
run(join(root,'setter/suite.mjs'),spec)
const host=join(spec,'hosts.json')
const copy=(src,dest,f)=>copyFileSync(join(src,f),join(dest,f))
if (mode==='auto') {
  const adapter=join(dir,'adapter.json')
  writeFileSync(adapter,JSON.stringify(Object.fromEntries(['propose','review'].map(name=>
    [name,[node,join(root,'mailbox.mjs'),join(dir,name)]]))))
  run(gateway,'auto',host,evidence,adapter)
} else if(mode==='replay') {
  const receipts=join(root,'receipts')
  run(gateway,'discover',host,evidence)
  assert.equal(hash(join(evidence,'request.json')),hash(join(receipts,'request.json')))
  copy(receipts,evidence,'proposals.json')
  run(gateway,'review',host,evidence)
  assert.equal(hash(join(evidence,'review-request.json')),hash(join(receipts,'review-request.json')))
  copy(receipts,evidence,'review.json')
  run(gateway,'apply',host,evidence)
} else throw Error('invalid mode')
