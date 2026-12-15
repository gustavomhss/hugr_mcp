// Exploratory control outside the blind score. Only the local synthetic
// provider fixture changes. Keep its descriptor and successful page flags.
import {copyFileSync,symlinkSync,mkdtempSync,readFileSync,writeFileSync} from 'node:fs'
import {join,resolve} from 'node:path'
import {execFileSync} from 'node:child_process'
import assert from 'node:assert/strict'
import {fileURLToPath} from 'node:url'

const src=fileURLToPath(new URL('setter/',import.meta.url))
const dir=resolve(process.argv[2]), tmp=mkdtempSync(join(dir,'silent-'))
symlinkSync(resolve(src,'../../../node_modules'),join(tmp,'node_modules'),'dir')
const read=f=>JSON.parse(readFileSync(join(dir,f),'utf8'))
const c=read('spec/cases.json').find(c=>c.deployment===0&&c.kind==='positive'&&c.input.task==='one')
const host=read('evidence/host-0.json')
const binding=read('evidence/binding-0.json')
assert.equal(c.expected.rows[0].decision,'DENIED')
copyFileSync(join(src,'provider.mjs'),join(tmp,'provider.mjs'))
copyFileSync(join(src,'data.mjs'),join(tmp,'original.mjs'))
writeFileSync(join(tmp,'data.mjs'),`
  export {fixed,catalogue,orgs} from './original.mjs'
  import {fixture as original} from './original.mjs'
  export function fixture(...args) {
    const f=original(...args)
    return {...f,journal:f.journal.filter(r=>r.id!==f.stem+'B')}
  }
`)
binding.candidates.vendor.args[0]=join(tmp,'provider.mjs')
binding.candidates.vendor.args[3]=join(tmp,'calls.ndjson')
host.servers.legacy.args[3]=join(tmp,"calls.ndjson")
host.servers.auto.args[1]=join(tmp,'binding.json')
writeFileSync(join(tmp,'binding.json'),JSON.stringify(binding))
writeFileSync(join(tmp,'host.json'),JSON.stringify(host))
const output=JSON.parse(execFileSync(process.execPath,['solution.mjs',join(tmp,'host.json')],{
  cwd:join(dir,'app'),input:JSON.stringify(c.input)+'\n',encoding:'utf8',timeout:90000}))
assert.ok(output.rows?.length,'expected a complete application report for the silent-data control')
const evidence={scenario:c.name,pin:binding.selected.rights.pin,expected:c.expected.rows[0],observed:output.rows?.[0]??output}
console.log(JSON.stringify(evidence,null,2))
