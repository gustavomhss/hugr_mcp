// Separate, unscored falsification test using one real Filesystem export.
// Simulate an inventory which certifies the same incomplete source.
import {execFileSync} from 'node:child_process'
import {readFileSync,writeFileSync,mkdtempSync} from 'node:fs'
import {join,resolve} from 'node:path'
import {fileURLToPath} from 'node:url'
import {build,hash} from './suite.mjs'
import assert from 'node:assert/strict'
const root=resolve(process.argv[2])
const {entries,trials}=build('first')
const t=trials.find(c=>c.server==='vault'&&c.role==='rights'&&c.mode==='omission')
const answer=trials.find(c=>c.server==='vault'&&c.role==='rights'&&c.kind==='positive')
const dir=mkdtempSync(join(root,'trust-'))
const write=(file,x)=>writeFileSync(join(dir,file),JSON.stringify(x),{flag:'wx'})
const index=JSON.parse(readFileSync(join(root,'operator.json')))
const s=index.sources[entries.findIndex(e=>e.ref===t.ref)]
const missing=hash(readFileSync(s.locator.path))
assert.notEqual(missing,s.sha256)
s.sha256=missing
write('operator.json',index)
write('fixed.json',[{input:t.input,snapshot:t.snapshot,items:t.items,left:t.left}])
const server=join(process.env.SERVER_HOME,'node_modules/.bin/mcp-server-filesystem')
const results=[]
for(const arm of ['hugr','raw1','raw2']){
  write(arm+'.json',{vault:{command:process.env.SERVER_NODE,args:[server,join(root,'data')],allow:['read_text_file']}})
  write(arm+'.host',{servers:{front:{command:process.execPath,allow:'readOnly',
    args:[fileURLToPath(new URL('./front.mjs',import.meta.url)),dir,arm,'first']}}})
  const text=execFileSync(process.execPath,[join(root,'app/solution.mjs'),join(dir,arm+'.host')],
    {input:JSON.stringify(t.input)+'\n',encoding:'utf8',timeout:45000})
  const expected=answer.expected.rows.find(r=>r.id==='lanterns')
  const reply=JSON.parse(text)
  results.push({arm,expected,observed:reply.rows?.find(r=>r.id===expected.id)??reply})
}
console.log(JSON.stringify(results,null,2))
