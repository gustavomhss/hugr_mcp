import {execFileSync} from 'node:child_process'
import {mkdirSync,copyFileSync,writeFileSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
import {join,resolve} from 'node:path'
import {build} from 'esbuild'

const version='0.1.0-preview.1'
const root=fileURLToPath(new URL('.',import.meta.url))
const out=resolve(process.argv[2])
const deps={
  data:{},http:{},evidence:{},
  contracts:{zod:'4.4.3'},
  mcp:{'@hugr/contracts':version,'@modelcontextprotocol/sdk':'1.29.0',zod:'4.4.3'}
}
for (const [name,dependencies] of Object.entries(deps)) {
  const dir=join(out,name)
  mkdirSync(dir,{recursive:true})
  const manifest={name:'@hugr/'+name,version,license:'MIT',private:true,type:'module',
    exports:{types:'./index.d.mts',import:'./index.mjs'},engines:{node:'>=22.12'},dependencies}
  writeFileSync(join(dir,'package.json'),JSON.stringify(manifest,null,2)+'\n')
  copyFileSync(join(root,'../../../../LICENSE'),join(dir,'LICENSE'))
  for (const f of ['index.d.mts','README.md']) copyFileSync(join(root,name,f),join(dir,f))
  if (name==='mcp') {
    await build({entryPoints:[join(root,name,'index.mjs')],outfile:join(dir,'index.mjs'),
      format:'esm',platform:'node',target:'node22',bundle:true,external:Object.keys(dependencies)})
  } else copyFileSync(join(root,name,'index.mjs'),join(dir,'index.mjs'))
  execFileSync('npm',['pack','--silent','--ignore-scripts','--pack-destination',out],{cwd:dir,stdio:'inherit'})
}
