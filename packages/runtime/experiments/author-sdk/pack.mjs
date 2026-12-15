import {build} from 'esbuild'
import {execFileSync} from 'node:child_process'
import {mkdirSync,copyFileSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
import {join,resolve} from 'node:path'

const root=fileURLToPath(new URL('./sdk/',import.meta.url))
const dest=resolve(process.argv[2])
mkdirSync(dest,{recursive:true})
for (const f of ['package.json','README.md']) copyFileSync(join(root,f),join(dest,f))
await build({entryPoints:[join(root,'index.mjs')],format:'esm',platform:'node',target:'node22',
  bundle:true,external:['@modelcontextprotocol/sdk/*','zod'],outfile:join(dest,'index.mjs')})
execFileSync('npm',['pack','--silent','--ignore-scripts'],{cwd:dest,stdio:'inherit'})
