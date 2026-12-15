// Export a standalone local demo from the tested fixture, without a package
// registry or host service at runtime. Start commands from the demo directory.
import {build} from 'esbuild'
import {execFileSync} from 'node:child_process'
import {fileURLToPath} from 'node:url'
import {join,resolve,dirname} from 'node:path'
import {copyFileSync,writeFileSync,readFileSync,existsSync,readdirSync} from 'node:fs'
const out=resolve(process.argv[2])
const source=fileURLToPath(new URL('../interop/',import.meta.url))
execFileSync(process.execPath,[join(source,'build.mjs'),out],{stdio:'inherit'})
const {metafile}=await build({absWorkingDir:source,entryPoints:['fixture.mjs','bridge.mjs','cli.mjs'],
  write:false,metafile:true,bundle:true,platform:'node',format:'esm',target:'node22',outdir:out})
await build({absWorkingDir:source,entryPoints:['fixture.mjs'],outfile:join(out,'vendor.mjs'),
  bundle:true,platform:'node',format:'esm',target:'node22',
  banner:{js:'import {createRequire as __requireFactory} from "node:module";const require=__requireFactory(import.meta.url);'}})
const notices=new Map()
for (const input of Object.keys(metafile.inputs)) {
  if (!input.includes('node_modules/')) continue
  let dir=dirname(resolve(source,input))
  while (dir!==dirname(dir) && dir.includes('node_modules/')) {
    const file=readdirSync(dir).find(f=>/^licen[cs]e([.-].*)?$/i.test(f))
    if (file && existsSync(join(dir,'package.json'))) {
      const pkg=JSON.parse(readFileSync(join(dir,'package.json')))
      notices.set(pkg.name+' '+pkg.version,readFileSync(join(dir,file),'utf8'))
      break
    }
    dir=dirname(dir)
  }
}
writeFileSync(join(out,'NOTICES.txt'),[...notices].map(([k,v])=>k+'\n'+v).join('\n\n'))
copyFileSync(join(source,'../../../../LICENSE'),join(out,'LICENSE'))
copyFileSync(join(source,'README.md'),join(out,'README.md'))
const server=profile=>({command:'node',args:['vendor.mjs',profile],allow:['scan']})
const scan={tool:'scan',rows:'records',cursor:'after',next:'next'}
const binding=(server,unit,scale)=>({...scan,server,expect:{unit},map:{id:{$:'row.id'},ms:{$:'row.n',scale}}})
const roles={
  latency:{bindings:[binding('old','s',1000),binding('fresh','ms',1)]},
  ownership:{bindings:[{...scan,server:'owners'}]}
}
const plans={report:{description:'Match measured latency with all responsible owners',
  input:{type:'object',additionalProperties:false,properties:{}},
  steps:[{id:'a',use:'latency'},{id:'b',use:'ownership'},
    {id:'joined',join:{left:'a',right:'b',on:[['id','id']]}}],result:{$:'steps.joined'}}}
for(const id of ['old','fresh']) {
  const servers={[id]:server(id),owners:server('owners')}
  writeFileSync(join(out,id+'.json'),JSON.stringify({servers,roles,plans},null,2)+'\n')
}
writeFileSync(join(out,'START.md'),`# Local demo, Node 22.12+

Extract the directory and run from inside it. No npm install or account.
The fixture servers are synthetic. See README.md for your own servers.

\`\`\`sh
node cli.mjs catalog old.json
echo '{}' | node cli.mjs run old.json report
echo '{}' | node cli.mjs run fresh.json report
\`\`\`

Both configurations use the same plan. Compare value across the two runs.
The same four matches and two unmatched records should be returned. Trace
identifies the different source tools and page contents. For an MCP client
launch node cli.mjs serve fresh.json in this directory. Call report with {}.
These are local read-only demo commands, never pass untrusted process configs.
`)
