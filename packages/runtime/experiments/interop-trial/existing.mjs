// Exercise a published third-party server and a previous unmodified MCP.
// Only expose a new synthetic directory and one read operation.
import {execFileSync} from 'node:child_process'
import {join,resolve} from 'node:path'
import {mkdtempSync,writeFileSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
import assert from 'node:assert/strict'

const base=fileURLToPath(new URL('.',import.meta.url))
const [dist,installed]=process.argv.slice(2).map(x=>resolve(x))
const dir=mkdtempSync(join(installed,'fixture-'))
const file=join(dir,'history.json')
writeFileSync(file,JSON.stringify({points:[{at:80,ok:true},{at:98,ok:false}]}))
const config={
  servers:{
    disk:{command:process.execPath,args:[join(installed,'node_modules/@modelcontextprotocol/server-filesystem/dist/index.js'),dir],allow:['read_text_file']},
    health:{command:process.execPath,args:[join(base,'../author-sdk/submissions/direct/small.mjs')],allow:['recovery_gap']}
  },
  roles:{
    history:{bindings:[{server:'disk',tool:'read_text_file',format:'json',args:{path:file}}]},
    gap:{bindings:[{server:'health',tool:'recovery_gap'}]}
  },
  plans:{check:{description:'Check the age of the last successful recovery point',
    input:{type:'object',properties:{now:{type:'integer'},limit:{type:'integer'}},additionalProperties:false,required:['now','limit']},
    steps:[
      {id:'records',use:'history'},
      {id:'result',use:'gap',args:{points:{$:'steps.records.points'},now:{$:'args.now'},limit:{$:'args.limit'}}}
    ],result:{$:'steps.result'}}}
}
const host=join(installed,'example.json')
writeFileSync(host,JSON.stringify(config,null,2))
const cli=(mode,...args)=>JSON.parse(execFileSync(process.execPath,[join(dist,'cli.mjs'),mode,host,...args],
  {input:JSON.stringify({now:100,limit:10}),cwd:installed,encoding:'utf8',timeout:60000}))
const catalog=cli('catalog')
assert.equal(catalog.length,2)
for (const role of Object.values(config.roles)) {
  const [binding]=role.bindings
  binding.pin=catalog.find(e=>e.server===binding.server && e.tool===binding.tool).pin
}
writeFileSync(host,JSON.stringify(config,null,2))
const report=cli('run','check')
assert.deepEqual(report.value,{latest:80,age:20,verdict:'late'})
assert.deepEqual(report.trace.map(x=>x.pin),catalog.map(x=>x.pin))
assert.deepEqual(report.trace.map(x=>x.tool),['read_text_file','recovery_gap'])
console.log(JSON.stringify(report))
